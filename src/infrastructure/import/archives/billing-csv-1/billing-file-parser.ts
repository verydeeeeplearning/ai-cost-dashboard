/**
 * 공통 실적 CSV의 필드다(2C 7-1). CSV 머리글은 snake_case(예를 들어 external_account_id)를 사용한다. 필수 필드는
 * 계정·기간·레코드 종류·원본 행 ID이고, 비용·사용량 필드는 레코드 종류별 규칙이 검사한다.
 */
export const BILLING_FILE_FIELDS = [
  'externalAccountId',
  'periodStart',
  'periodEnd',
  'recordKind',
  'sourceRecordId',
  'costKind',
  'amount',
  'currency',
  'component',
  'quantity',
  'unit',
  'externalProjectId',
  'workspaceId',
  'modelId',
  'dimension',
  'taxIncluded',
  'creditsIncluded',
  'finalized',
  'note',
] as const
export type BillingFileField = (typeof BILLING_FILE_FIELDS)[number]

export const REQUIRED_BILLING_FILE_FIELDS: readonly BillingFileField[] = [
  'externalAccountId',
  'periodStart',
  'periodEnd',
  'recordKind',
  'sourceRecordId',
]

/** 파일에서 읽은 행 하나다. 값은 앞뒤 공백만 지운 문자열이며, 빈 칸은 빈 문자열이다. */
export interface RawBillingRow {
  /** 행이 시작하는 파일의 줄 번호다. 인용한 값 안의 줄바꿈도 센다. */
  readonly rowNumber: number
  readonly values: Readonly<Record<BillingFileField, string>>
}

/** 파일 구조는 읽었지만 행 하나를 읽을 수 없는 경우다. */
export interface BillingFileRowError {
  readonly rowNumber: number
  readonly code: 'COLUMN_COUNT'
}

export interface ParsedBillingFile {
  readonly rows: readonly RawBillingRow[]
  readonly rowErrors: readonly BillingFileRowError[]
}

/**
 * 공급업체 CSV의 머리글을 공통 필드로 대응한다. 키는 원래 머리글(대소문자·앞뒤 공백 무시)이고, 값은 공통 필드다.
 * 대응하지 않은 머리글은 공통 CSV의 snake_case 이름이어야 한다.
 */
export type BillingColumnMap = Readonly<Record<string, BillingFileField>>

/** 실적 파일 파서다. 파일 전체를 읽을 수 없으면 INVALID_IMPORT 오류를 던진다. */
export interface BillingFileParser {
  parse(input: {
    readonly bytes: Uint8Array
    readonly columnMap?: BillingColumnMap
  }): ParsedBillingFile
}
