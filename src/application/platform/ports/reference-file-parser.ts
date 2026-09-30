import type { PriceMarketInput } from '@/domain/value-objects/vendor-price-key'
import type { CandidateIssue } from './ingestion'

/** 가격 파일의 필드다. CSV는 snake_case 머리글, JSON은 같은 이름의 camelCase 필드를 사용한다. */
export const PRICE_FILE_FIELDS = [
  'provider',
  'channel',
  'modelId',
  'optionId',
  'region',
  'dimension',
  'unitQuantity',
  'rate',
  'currency',
  'effectiveFrom',
  'effectiveUntil',
  'batch',
  'contextFrom',
  'contextUntil',
  'commitmentMonths',
  'billingPeriod',
  'sourceRef',
] as const
export type PriceFileField = (typeof PRICE_FILE_FIELDS)[number]

/** 반드시 있어야 하는 필드다. */
export const REQUIRED_PRICE_FILE_FIELDS: readonly PriceFileField[] = [
  'provider',
  'channel',
  'modelId',
  'dimension',
  'unitQuantity',
  'rate',
  'currency',
]

/** 파일에서 읽은 행 하나다. 값은 해석하지 않은 문자열이며, 빈 칸은 빈 문자열이다. */
export interface RawPriceRow {
  /** CSV는 행이 시작하는 파일의 줄 번호, JSON은 prices 배열의 순서(1부터)다. */
  readonly rowNumber: number
  readonly values: Readonly<Record<PriceFileField, string>>
}

/**
 * 외부 출처 커넥터가 만드는 가격 행이다(2C 4-2). 파일 필드 밖의 구조화된 값은 커넥터가 원문에서 직접 읽은 값만
 * 넣는다. sourceIssues는 커넥터가 원문 구조에서 확인한 문제이고, location은 원문 안의 위치(예를 들어
 * data[3].pricing.prompt)다.
 */
export interface SourcePriceRow extends RawPriceRow {
  /** 구성 단위(예를 들어 VM 1대)에 들어 있는 GPU 수다. */
  readonly gpusPerUnit?: string
  /** 구성 단위 1개의 약정 전체 선납액이다. */
  readonly upfrontAmount?: string
  readonly market?: PriceMarketInput
  readonly sourceIssues?: readonly CandidateIssue[]
  readonly location?: string
}

/** 파일 구조는 읽었지만 행 하나를 읽을 수 없는 경우다. */
export interface PriceFileRowError {
  readonly rowNumber: number
  readonly code: 'COLUMN_COUNT'
}

export interface ParsedPriceFile {
  readonly rows: readonly RawPriceRow[]
  readonly rowErrors: readonly PriceFileRowError[]
}

/**
 * 수동 가격 파일(CSV, JSON)을 행으로 읽는다. 파일 크기·인코딩·머리글·금지 열·행 수 오류는 INVALID_IMPORT 오류로
 * 파일 전체를 거부하고, 원문 값을 오류 정보에 넣지 않는다. 값의 의미 검사는 정규화(UC46)가 수행한다.
 */
export interface ReferenceFileParser {
  parse(input: { readonly format: 'csv' | 'json'; readonly bytes: Uint8Array }): ParsedPriceFile
}
