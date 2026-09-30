import type { IdGenerator } from '@/application/ports/id-generator'
import {
  normalizeBillingRows,
  type NormalizedActualRecord,
} from '@/application/platform/billing/normalize-billing-rows'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BillingRecordRow,
  BillingSourceKind,
  BillingTotals,
  BillingValidation,
} from '@/application/platform/ports/billing'
import type {
  BillingFileRowError,
  RawBillingRow,
} from '@/application/platform/ports/billing-file-parser'
import type { BillingTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  ActualCostKind,
  ActualGrain,
  ActualRecordKind,
} from '@/domain/platform/billing/actual-record'
import { Decimal } from '@/domain/value-objects/decimal'

/** 조직당 저장할 수 있는 실적 행 수다. */
export const MAX_ORGANIZATION_BILLING_RECORDS = 100_000

/** 정규화와 검증을 마친 배치 초안이다. CSV 파일과 API 동기화가 같은 형식을 사용한다. */
export interface BillingImportDraft {
  readonly records: readonly NormalizedActualRecord[]
  readonly externalAccountId: string
  readonly recordKind: ActualRecordKind
  readonly costKind: ActualCostKind | null
  readonly grain: ActualGrain
  readonly periodStart: string
  readonly periodEnd: string
  readonly validation: BillingValidation
  readonly errorCount: number
}

const fileError = (code: string, message: string) =>
  new PlatformError('INVALID_IMPORT', message, {
    fieldErrors: [{ path: 'file', code, message }],
  })

/** 문제가 없는 행의 합계다. 비용은 구성 요소·통화별, 사용량은 단위별로 더한다. */
export function billingTotals(records: readonly NormalizedActualRecord[]): BillingTotals {
  const costs = new Map<string, Decimal>()
  const usage = new Map<string, Decimal>()
  for (const record of records) {
    if (record.issues.length > 0) continue
    if (record.recordKind === 'cost') {
      const key = `${record.component}|${record.currency}`
      costs.set(key, (costs.get(key) ?? Decimal.ZERO).plus(Decimal.parse(record.amount!)))
    } else if (record.recordKind === 'usage') {
      usage.set(
        record.unit!,
        (usage.get(record.unit!) ?? Decimal.ZERO).plus(Decimal.parse(record.quantity!)),
      )
    }
  }
  return {
    costs: [...costs.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, amount]) => {
        const [component, currency] = key.split('|') as [
          BillingTotals['costs'][number]['component'],
          string,
        ]
        return { component, currency, amount: amount.toString() }
      }),
    usage: [...usage.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([unit, quantity]) => ({ unit, quantity: quantity.toString() })),
  }
}

/**
 * 공통 실적 행을 배치 초안으로 만든다. 계정·레코드 종류·비용 종류·집계 단위·통화가 섞이면 한 배치로 확정하지 않도록
 * INVALID_IMPORT로 거부하고, 문제가 없는 행이 없으면 NO_VALID_ROWS로 거부한다. 배치 기간은 정상 행의 가장 이른 시작일부터
 * 가장 늦은 종료일까지다.
 */
export function draftBillingImport(
  rows: readonly RawBillingRow[],
  rowErrors: readonly BillingFileRowError[] = [],
): BillingImportDraft {
  const { records: normalized, fileIssues } = normalizeBillingRows(rows)
  if (fileIssues.length > 0)
    throw new PlatformError(
      'INVALID_IMPORT',
      '1개 파일에는 1개 계정·레코드 종류·비용 종류·집계 단위·통화만 입력한다. 파일을 나누어 입력한다.',
      {
        fieldErrors: fileIssues.map(({ code }) => ({
          path: 'file',
          code,
          message: '파일을 나누어 입력한다',
        })),
      },
    )
  // 키 원문이나 이메일이 있는 파일은 원문 바이트를 근거로 보관하게 되므로, 행 문제로 남기지 않고 파일 전체를 거부한다.
  const secretRows = normalized
    .filter(({ issues }) => issues.some(({ code }) => code === 'SECRET_VALUE'))
    .map(({ rowNumber }) => rowNumber)
  if (secretRows.length > 0)
    throw new PlatformError(
      'INVALID_IMPORT',
      '키 원문이나 이메일로 보이는 값이 있다. 값을 지운 파일을 다시 입력한다.',
      {
        fieldErrors: [
          {
            path: 'file',
            code: 'SECRET_VALUE',
            message: `비밀 값으로 보이는 행: ${secretRows.slice(0, 20).join(', ')}`,
          },
        ],
      },
    )
  const records = [
    ...normalized,
    ...rowErrors.map((error): NormalizedActualRecord => ({
      ...emptyRecord(error.rowNumber),
      issues: [{ field: 'row', code: error.code }],
    })),
  ].sort((left, right) => left.rowNumber - right.rowNumber)
  const valid = records.filter(({ issues }) => issues.length === 0)
  const first = valid[0]
  if (first === undefined)
    throw fileError('NO_VALID_ROWS', '문제가 없는 실적 행이 없다. 행 오류를 고친 뒤 다시 입력한다.')
  return {
    records,
    externalAccountId: first.externalAccountId,
    recordKind: first.recordKind!,
    costKind: first.costKind,
    grain: first.grain!,
    periodStart: valid.map(({ periodStart }) => periodStart).sort()[0]!,
    periodEnd: valid
      .map(({ periodEnd }) => periodEnd)
      .sort()
      .at(-1)!,
    validation: { fileIssues: [], validRowCount: valid.length, totals: billingTotals(records) },
    errorCount: records.length - valid.length,
  }
}

/** 조직의 실적 행 한도를 확인한다. */
export async function requireRecordCapacity(
  tx: BillingTransactionalPorts,
  organizationId: string,
  rows: number,
): Promise<void> {
  if ((await tx.billing.countRecords(organizationId)) + rows > MAX_ORGANIZATION_BILLING_RECORDS)
    throw new PlatformError(
      'QUOTA_EXCEEDED',
      `조직의 실적 행은 ${MAX_ORGANIZATION_BILLING_RECORDS.toLocaleString('en-US')}개까지 저장한다.`,
    )
}

/**
 * 배치와 행을 미리보기 상태로 저장한다. 원문 근거와 수집 실행은 호출자가 먼저 저장하며, 이 함수는 현재 실적 포인터를
 * 바꾸지 않는다.
 */
export async function storeBillingImport(
  tx: BillingTransactionalPorts,
  context: RequestContext,
  ids: IdGenerator,
  input: {
    readonly organizationId: string
    readonly draft: BillingImportDraft
    readonly sourceId: string
    readonly runId: string
    readonly evidenceId: string
    readonly connectionId: string | null
    readonly provider: string
    readonly sourceKind: BillingSourceKind
    readonly fileHash: string
    readonly fileName: string | null
  },
): Promise<string> {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  const { draft } = input
  const importId = ids.next()
  await tx.billing.insertImport({
    id: importId,
    organizationId: input.organizationId,
    sourceId: input.sourceId,
    runId: input.runId,
    evidenceId: input.evidenceId,
    connectionId: input.connectionId,
    provider: input.provider,
    externalAccountId: draft.externalAccountId,
    sourceKind: input.sourceKind,
    recordKind: draft.recordKind,
    costKind: draft.costKind,
    grain: draft.grain,
    periodStart: draft.periodStart,
    periodEnd: draft.periodEnd,
    fileHash: input.fileHash,
    fileName: input.fileName,
    completeness: draft.errorCount === 0 ? 'complete' : 'partial',
    rowCount: draft.records.length,
    errorCount: draft.errorCount,
    validation: draft.validation,
    createdBy: context.actor.userId,
    createdAt: context.now,
    requestId: context.requestId,
  })
  await tx.billing.insertRecords(
    draft.records.map((record) => recordRow(record, importId, input.organizationId, ids)),
  )
  return importId
}

function emptyRecord(rowNumber: number): NormalizedActualRecord {
  return {
    rowNumber,
    recordKey: `invalid-row:${rowNumber}`,
    externalAccountId: '',
    sourceRecordId: '',
    recordKind: null,
    costKind: null,
    component: null,
    periodStart: '',
    periodEnd: '',
    grain: null,
    amount: null,
    currency: null,
    quantity: null,
    unit: null,
    externalProjectId: null,
    workspaceId: null,
    modelId: null,
    dimension: null,
    taxIncluded: null,
    creditsIncluded: null,
    finalized: null,
    note: null,
    issues: [],
  }
}

function recordRow(
  record: NormalizedActualRecord,
  importId: string,
  organizationId: string,
  ids: IdGenerator,
): BillingRecordRow {
  const valid = record.issues.length === 0
  return {
    id: ids.next(),
    importId,
    organizationId,
    rowNumber: record.rowNumber,
    recordKey: record.recordKey,
    recordKind: record.recordKind,
    costKind: record.costKind,
    component: record.component,
    sourceRecordId: record.sourceRecordId,
    periodStart: record.periodStart,
    periodEnd: record.periodEnd,
    externalProjectId: record.externalProjectId,
    workspaceId: record.workspaceId,
    modelId: record.modelId,
    dimension: record.dimension,
    amount: valid ? record.amount : null,
    currency: record.currency,
    quantity: valid ? record.quantity : null,
    unit: record.unit,
    taxIncluded: record.taxIncluded,
    creditsIncluded: record.creditsIncluded,
    finalized: record.finalized,
    note: record.note,
    issues: record.issues,
    valid,
    included: valid,
  }
}
