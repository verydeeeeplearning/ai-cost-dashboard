import type { ByteHasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  normalizeBillingRows,
  type NormalizedActualRecord,
} from '@/application/platform/billing/normalize-billing-rows'
import type { BillingImportDetailDto } from '@/application/platform/dtos/billing'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BillingRecordRow,
  BillingTotals,
  BillingValidation,
} from '@/application/platform/ports/billing'
import type {
  BillingColumnMap,
  BillingFileParser,
} from '@/application/platform/ports/billing-file-parser'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import type {
  ActualCostKind,
  ActualGrain,
  ActualRecordKind,
} from '@/domain/platform/billing/actual-record'
import { Decimal } from '@/domain/value-objects/decimal'
import { billingImportDetail } from './billing-import-detail'

/** 조직당 저장할 수 있는 실적 행 수다. */
export const MAX_ORGANIZATION_BILLING_RECORDS = 100_000
export const BILLING_CSV_PARSER_VERSION = 'billing-csv/1'
const PROVIDER = /^[a-z0-9][a-z0-9-]{0,39}$/

export interface BillingImportRequest {
  readonly organizationId: string
  /** 공급업체 이름(예를 들어 openai, anthropic, aws)이다. 소문자·숫자·하이픈만 사용한다. */
  readonly provider: string
  readonly fileName: string
  readonly bytes: Uint8Array
  readonly columnMap?: BillingColumnMap
}

/** 트랜잭션 밖에서 해석하고 검증한 파일이다. */
export interface PreparedBillingImport {
  readonly request: BillingImportRequest
  readonly fileHash: string
  readonly safeName: string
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

function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? ''
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return (cleaned === '' ? 'billing.csv' : cleaned).slice(0, 200)
}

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
 * 실적 파일을 미리보기 배치로 등록한다(UC35, M5). 파일 해석·정규화·합계는 트랜잭션 밖에서 계산하고, 원문 바이트·근거·
 * 배치·행·감사 기록은 한 트랜잭션에서 저장한다. 이 단계는 현재 실적 포인터를 바꾸지 않는다. 같은 조직이 같은 원문을
 * 다시 올리면 기존 배치를 반환한다.
 */
export class PrepareBillingImport {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
      readonly parser: BillingFileParser
      readonly ids: IdGenerator
      readonly hasher: ByteHasher
    },
  ) {}

  async prepare(request: BillingImportRequest): Promise<PreparedBillingImport> {
    if (!PROVIDER.test(request.provider))
      throw new PlatformError('VALIDATION_FAILED', undefined, {
        fieldErrors: [
          {
            path: 'provider',
            code: 'INVALID_PROVIDER',
            message: '공급업체 이름은 소문자·숫자·하이픈 40자 이하다',
          },
        ],
      })
    const parsed = this.dependencies.parser.parse({
      bytes: request.bytes,
      ...(request.columnMap === undefined ? {} : { columnMap: request.columnMap }),
    })
    const { records: normalized, fileIssues } = normalizeBillingRows(parsed.rows)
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
    const records = [
      ...normalized,
      ...parsed.rowErrors.map((error): NormalizedActualRecord => ({
        ...emptyRecord(error.rowNumber),
        issues: [{ field: 'row', code: error.code }],
      })),
    ].sort((left, right) => left.rowNumber - right.rowNumber)
    const valid = records.filter(({ issues }) => issues.length === 0)
    const first = valid[0]
    if (first === undefined)
      throw fileError(
        'NO_VALID_ROWS',
        '문제가 없는 실적 행이 없다. 행 오류를 고친 뒤 다시 입력한다.',
      )
    const periodStart = valid.map(({ periodStart }) => periodStart).sort()[0]!
    const periodEnd = valid
      .map(({ periodEnd }) => periodEnd)
      .sort()
      .at(-1)!
    return {
      request,
      fileHash: await this.dependencies.hasher.sha256HexOfBytes(request.bytes),
      safeName: safeFileName(request.fileName),
      records,
      externalAccountId: first.externalAccountId,
      recordKind: first.recordKind!,
      costKind: first.costKind,
      grain: first.grain!,
      periodStart,
      periodEnd,
      validation: {
        fileIssues: [],
        validRowCount: valid.length,
        totals: billingTotals(records),
      },
      errorCount: records.length - valid.length,
    }
  }

  execute(
    context: RequestContext,
    prepared: PreparedBillingImport,
    transaction?: BillingTransactionalPorts | null,
  ): Promise<BillingImportDetailDto> {
    if (transaction) return this.register(context, prepared, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.register(context, prepared, tx))
  }

  private async register(
    context: RequestContext,
    prepared: PreparedBillingImport,
    tx: BillingTransactionalPorts,
  ): Promise<BillingImportDetailDto> {
    const { organizationId } = prepared.request
    await requireOrganization(tx, context, organizationId, 'billing.manage', true)
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const userId = context.actor.userId
    const sourceId = await tx.billing.ensureCsvSource(organizationId, this.dependencies.ids.next())
    const scope = { kind: 'organization', organizationId } as const
    const dedupKey = `billing-upload:org:${organizationId}:${prepared.fileHash}`
    const existing = await tx.ingestion.findRunByDedupKey(dedupKey)
    if (existing !== null) {
      const stored = await tx.billing.findImportByRun(organizationId, existing.id)
      if (stored === null) throw new PlatformError('INTEGRITY_VIOLATION')
      return billingImportDetail(tx, stored, { duplicate: true })
    }
    const stored = await tx.billing.countRecords(organizationId)
    if (stored + prepared.records.length > MAX_ORGANIZATION_BILLING_RECORDS)
      throw new PlatformError(
        'QUOTA_EXCEEDED',
        `조직의 실적 행은 ${MAX_ORGANIZATION_BILLING_RECORDS.toLocaleString('en-US')}개까지 저장한다.`,
      )

    const runId = this.dependencies.ids.next()
    await tx.ingestion.insertRun({
      id: runId,
      sourceId,
      scope,
      trigger: 'manual_import',
      dedupKey,
      parserVersion: BILLING_CSV_PARSER_VERSION,
      status: 'running',
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: context.requestId,
      createdBy: userId,
    })
    const evidence = await tx.ingestion.addEvidence({
      id: this.dependencies.ids.next(),
      sourceId,
      runId,
      scope,
      sourceUrl: `upload:${prepared.safeName}`,
      pageIndex: 0,
      rawHash: prepared.fileHash,
      byteLength: prepared.request.bytes.byteLength,
      contentType: 'text/csv',
      observedAt: context.now,
      parserVersion: BILLING_CSV_PARSER_VERSION,
      bytes: prepared.request.bytes,
      safeResponseMetadata: { contentType: 'text/csv' },
    })
    const importId = this.dependencies.ids.next()
    await tx.billing.insertImport({
      id: importId,
      organizationId,
      sourceId,
      runId,
      evidenceId: evidence.id,
      connectionId: null,
      provider: prepared.request.provider,
      externalAccountId: prepared.externalAccountId,
      sourceKind: 'csv',
      recordKind: prepared.recordKind,
      costKind: prepared.costKind,
      grain: prepared.grain,
      periodStart: prepared.periodStart,
      periodEnd: prepared.periodEnd,
      fileHash: prepared.fileHash,
      fileName: prepared.safeName,
      completeness: prepared.errorCount === 0 ? 'complete' : 'partial',
      rowCount: prepared.records.length,
      errorCount: prepared.errorCount,
      validation: prepared.validation,
      createdBy: userId,
      createdAt: context.now,
      requestId: context.requestId,
    })
    await tx.billing.insertRecords(
      prepared.records.map((record) =>
        recordRow(record, importId, organizationId, this.dependencies.ids),
      ),
    )
    await tx.ingestion.finishRun(runId, {
      status: 'completed',
      pageCount: 1,
      recordCount: prepared.records.length,
      lastErrorCode: null,
      finishedAt: context.now,
    })
    await recordAuditEvent(
      context,
      {
        organizationId,
        action: 'billing.import_created',
        targetId: importId,
        details: {
          rows: prepared.records.length,
          errors: prepared.errorCount,
          fileHash: prepared.fileHash,
        },
      },
      tx.audit,
    )
    const created = await tx.billing.findImport(organizationId, importId)
    if (created === null) throw new PlatformError('INTEGRITY_VIOLATION')
    return billingImportDetail(tx, created, { duplicate: false })
  }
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
