import type { RawBillingRow } from '@/application/platform/ports/billing-file-parser'
import {
  actualGrainOf,
  actualRecordIssues,
  type ActualComponent,
  type ActualCostKind,
  type ActualGrain,
  type ActualRecordIssue,
  type ActualRecordKind,
} from '@/domain/platform/billing/actual-record'
import { Decimal } from '@/domain/value-objects/decimal'

/**
 * 정규화한 실적 행이다(2C 7-1). 비용 행은 amount·currency·costKind·component가 있고, 사용량 행은 quantity·unit이 있다.
 * 값이 없는 필드는 null이며 0으로 채우지 않는다. 문제가 있는 행도 행 번호와 문제를 미리보기에 표시하기 위해 반환한다.
 */
export interface NormalizedActualRecord {
  readonly rowNumber: number
  /** 배치 안의 중복 키다. 계정·레코드 종류·비용 종류·기간·원본 행 ID로 만든다. */
  readonly recordKey: string
  readonly externalAccountId: string
  readonly sourceRecordId: string
  readonly recordKind: ActualRecordKind | null
  readonly costKind: ActualCostKind | null
  readonly component: ActualComponent | null
  readonly periodStart: string
  readonly periodEnd: string
  readonly grain: ActualGrain | null
  readonly amount: string | null
  readonly currency: string | null
  readonly quantity: string | null
  readonly unit: string | null
  readonly externalProjectId: string | null
  readonly workspaceId: string | null
  readonly modelId: string | null
  readonly dimension: string | null
  readonly taxIncluded: boolean | null
  readonly creditsIncluded: boolean | null
  readonly finalized: boolean | null
  readonly note: string | null
  readonly issues: readonly ActualRecordIssue[]
}

/** 파일 전체의 문제다. 1개 파일은 1개 계정·레코드 종류·비용 종류·집계 단위를 사용해야 한다. */
export interface BillingFileIssue {
  readonly code:
    | 'FILE_MIXED_ACCOUNT'
    | 'FILE_MIXED_RECORD_KIND'
    | 'FILE_MIXED_COST_KIND'
    | 'FILE_MIXED_GRAIN'
    | 'FILE_MIXED_CURRENCY'
}

export interface NormalizedBillingFile {
  readonly records: readonly NormalizedActualRecord[]
  readonly fileIssues: readonly BillingFileIssue[]
}

const MAX_TEXT = 200
const MAX_NOTE = 500

const optional = (value: string, limit = MAX_TEXT) => (value === '' ? null : value.slice(0, limit))

/**
 * 키 원문이나 이메일로 보이는 값이다(Task 7.9). OpenAI(sk-, sk-proj-)와 Anthropic(sk-ant-) 키, 이메일 주소를 찾는다.
 * 설명·차원 열에 붙여 넣은 비밀 값을 DB에 저장하지 않기 위해서다.
 */
const SECRET_VALUE = /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/

/** 비밀 값을 검사하는 선택 텍스트 열과 공통 CSV의 열 이름이다. */
const FREE_TEXT_FIELDS = [
  ['externalProjectId', 'external_project_id'],
  ['workspaceId', 'workspace_id'],
  ['modelId', 'model_id'],
  ['dimension', 'dimension'],
  ['note', 'note'],
] as const

function booleanOf(value: string, field: string, issues: ActualRecordIssue[]): boolean | null {
  const lowered = value.toLowerCase()
  if (lowered === '') return null
  if (lowered === 'true') return true
  if (lowered === 'false') return false
  issues.push({ field, code: 'BOOLEAN_INVALID' })
  return null
}

/** 10진 문자열을 정규 표기로 바꾼다. 규칙 검사를 통과한 값만 바꾸며, 틀린 값은 원래 문자열을 유지한다. */
function decimalText(value: string): string | null {
  if (value === '') return null
  try {
    return Decimal.parse(value).toString()
  } catch {
    return value
  }
}

/** 행 1개를 정규화한다. */
function normalizeRow(row: RawBillingRow): NormalizedActualRecord {
  const values = row.values
  const issues: ActualRecordIssue[] = [...actualRecordIssues(values)]
  if (values.externalAccountId === '')
    issues.push({ field: 'external_account_id', code: 'ACCOUNT_REQUIRED' })
  if (values.sourceRecordId === '')
    issues.push({ field: 'source_record_id', code: 'SOURCE_RECORD_ID_REQUIRED' })
  const secret = new Set(
    FREE_TEXT_FIELDS.filter(([key]) => SECRET_VALUE.test(values[key])).map(([key, field]) => {
      issues.push({ field, code: 'SECRET_VALUE' })
      return key
    }),
  )
  const text = (key: (typeof FREE_TEXT_FIELDS)[number][0], limit = MAX_TEXT) =>
    secret.has(key) ? null : optional(values[key], limit)
  const taxIncluded = booleanOf(values.taxIncluded, 'tax_included', issues)
  const creditsIncluded = booleanOf(values.creditsIncluded, 'credits_included', issues)
  const finalized = booleanOf(values.finalized, 'finalized', issues)
  const recordKind =
    values.recordKind === 'cost' || values.recordKind === 'usage' ? values.recordKind : null
  const isCost = recordKind === 'cost'
  return {
    rowNumber: row.rowNumber,
    recordKey: [
      values.externalAccountId,
      values.recordKind,
      isCost ? values.costKind : '',
      values.periodStart,
      values.periodEnd,
      values.sourceRecordId,
    ].join('|'),
    externalAccountId: values.externalAccountId,
    sourceRecordId: values.sourceRecordId,
    recordKind,
    costKind: isCost ? ((values.costKind || null) as ActualCostKind | null) : null,
    component: isCost ? ((values.component || null) as ActualComponent | null) : null,
    periodStart: values.periodStart,
    periodEnd: values.periodEnd,
    grain: actualGrainOf(values.periodStart, values.periodEnd),
    amount: isCost ? decimalText(values.amount) : null,
    currency: isCost ? optional(values.currency) : null,
    quantity: recordKind === 'usage' ? decimalText(values.quantity) : null,
    unit: recordKind === 'usage' ? optional(values.unit.trim()) : null,
    externalProjectId: text('externalProjectId'),
    workspaceId: text('workspaceId'),
    modelId: text('modelId'),
    dimension: text('dimension'),
    taxIncluded,
    creditsIncluded,
    finalized,
    note: text('note', MAX_NOTE),
    issues,
  }
}

/** 한 파일 안에서 두 가지 이상인 값이다. 빈 값(행 문제로 이미 표시한 값)은 세지 않는다. */
function mixed(records: readonly NormalizedActualRecord[], key: keyof NormalizedActualRecord) {
  return (
    new Set(
      records
        .map((record) => record[key])
        .filter((value) => value !== null && value !== undefined && value !== ''),
    ).size > 1
  )
}

/**
 * 공통 실적 CSV의 행을 정규화한다(2C 7-1, Task 7.2). 행마다 도메인 규칙과 필수 식별자를 검사하고, 같은 배치에서 같은
 * 중복 키가 다시 나오면 DUPLICATE_RECORD로 표시한다. 또한 파일 하나에 계정·레코드 종류·비용 종류·집계 단위·통화가 섞이면
 * 파일 문제로 반환하므로, 이 배치는 확정할 수 없다. 비용과 사용량, 보고 비용과 청구 비용을 한 배치에 합치지 않기
 * 위해서다.
 */
export function normalizeBillingRows(rows: readonly RawBillingRow[]): NormalizedBillingFile {
  const seen = new Set<string>()
  const records = rows.map((row) => {
    const record = normalizeRow(row)
    if (!seen.has(record.recordKey)) {
      seen.add(record.recordKey)
      return record
    }
    return {
      ...record,
      issues: [...record.issues, { field: 'source_record_id', code: 'DUPLICATE_RECORD' }],
    }
  })
  const fileIssues: BillingFileIssue[] = []
  if (mixed(records, 'externalAccountId')) fileIssues.push({ code: 'FILE_MIXED_ACCOUNT' })
  if (mixed(records, 'recordKind')) fileIssues.push({ code: 'FILE_MIXED_RECORD_KIND' })
  if (mixed(records, 'costKind')) fileIssues.push({ code: 'FILE_MIXED_COST_KIND' })
  if (mixed(records, 'grain')) fileIssues.push({ code: 'FILE_MIXED_GRAIN' })
  if (mixed(records, 'currency')) fileIssues.push({ code: 'FILE_MIXED_CURRENCY' })
  return { records, fileIssues }
}
