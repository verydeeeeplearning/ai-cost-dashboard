import 'server-only'
import type { BillingApiPage } from '@/application/platform/ports/billing-connections'
import {
  BILLING_FILE_FIELDS,
  type BillingFileField,
  type RawBillingRow,
} from '@/application/platform/ports/billing-file-parser'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import { DECIMAL_SCALE } from '@/domain/value-objects/decimal'
import {
  LosslessNumber,
  SourceHttpClient,
  SourceHttpError,
  type AddressLookup,
  type FetchLike,
  type SourceEndpoint,
  type SourceResponse,
} from '@/infrastructure/ingestion/http/source-http-client'

/** 청구 API 어댑터의 공통 의존성이다. 키는 서버 등록부가 alias로 제공한다. */
export interface BillingApiAdapterOptions {
  readonly credential: (alias: string) => string | null
  readonly fetch?: FetchLike
  readonly lookup?: AddressLookup
  readonly now?: () => Date
}

/** 어댑터가 SourceHttpClient에만 전달하는 임시 환경 변수 이름이다. 키는 요청 머리글에만 들어간다. */
export const BILLING_KEY_ENV = 'BILLING_ADAPTER_KEY'

const DAY_MS = 86_400_000

/** 공통 실적 행을 만든다. 지정하지 않은 필드는 빈 문자열이다. */
export function billingRow(
  rowNumber: number,
  values: Partial<Record<BillingFileField, string>>,
): RawBillingRow {
  const empty = Object.fromEntries(BILLING_FILE_FIELDS.map((field) => [field, ''])) as Record<
    BillingFileField,
    string
  >
  return { rowNumber, values: { ...empty, ...values } }
}

/** YYYY-MM-DD의 UTC 자정 Unix 초다. */
export const unixOf = (date: string) => Math.floor(Date.parse(`${date}T00:00:00.000Z`) / 1000)

/** Unix 초를 UTC 날짜(YYYY-MM-DD)로 바꾼다. */
export const dateOfUnix = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10)

/** RFC 3339 시각의 UTC 날짜다. */
export const dateOfTimestamp = (text: string) => {
  const time = Date.parse(text)
  return Number.isNaN(time)
    ? ''
    : new Date(Math.floor(time / DAY_MS) * DAY_MS).toISOString().slice(0, 10)
}

/**
 * JSON 숫자의 원문 표기를 10진 문자열로 바꾼다. 지수 표기(예를 들어 1.5e-7)는 자릿수를 잃지 않고 펼친다. 숫자가 아니면
 * null이다.
 */
export function decimalText(value: unknown): string | null {
  const raw = value instanceof LosslessNumber ? value.raw : typeof value === 'string' ? value : null
  if (raw === null) return null
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw.trim())
  if (match === null) return null
  const [, sign, integer, fraction = '', exponentText = '0'] = match
  const digits = `${integer}${fraction}`
  const point = integer!.length + Number(exponentText)
  const padded =
    point <= 0
      ? `0.${'0'.repeat(-point)}${digits}`
      : point >= digits.length
        ? `${digits}${'0'.repeat(point - digits.length)}`
        : `${digits.slice(0, point)}.${digits.slice(point)}`
  const [whole, part = ''] = padded.split('.')
  const trimmedWhole = whole!.replace(/^0+(?=\d)/, '')
  const trimmedPart = part.replace(/0+$/, '')
  const text = trimmedPart === '' ? trimmedWhole : `${trimmedWhole}.${trimmedPart}`
  return text === '0' || sign === '' ? text : `-${text}`
}

/**
 * 공급업체 금액을 실적 규칙의 소수점 12자리로 half-even 반올림한 10진 문자열이다. 예를 들어 OpenAI는 소수점 17자리까지
 * 반환하므로, 원문은 근거 바이트에 보관하고 행 금액만 12자리로 맞춘다. 반올림 오차는 행마다 5×10^-13 이하다. 숫자가
 * 아니면 null이다.
 */
export function amountText(value: unknown): string | null {
  const text = decimalText(value)
  if (text === null) return null
  const [, sign, whole, fraction = ''] = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text)!
  if (fraction.length <= DECIMAL_SCALE) return text
  const kept = BigInt(`${whole}${fraction.slice(0, DECIMAL_SCALE)}`)
  const rest = fraction.slice(DECIMAL_SCALE)
  const half = `5${'0'.repeat(rest.length - 1)}`
  const roundUp = rest > half || (rest === half && kept % 2n === 1n)
  const units = (roundUp ? kept + 1n : kept).toString().padStart(DECIMAL_SCALE + 1, '0')
  return decimalText(`${sign}${units.slice(0, -DECIMAL_SCALE)}.${units.slice(-DECIMAL_SCALE)}`)
}

/** 정수 사용량 값이다. 음수나 정수가 아니면 null이다. */
export function countText(value: unknown): string | null {
  const text = decimalText(value)
  return text !== null && /^\d+$/.test(text) ? text : null
}

export const structureChanged = (message: string) =>
  new SourceConnectorError('SOURCE_STRUCTURE_CHANGED', message, false)

/**
 * HTTP 실패를 수집 오류로 바꾼다. 인증 거부(401·403)는 키나 권한을 고쳐야 하므로 다시 시도하지 않는다. 메시지에는
 * 안전한 주소와 상태만 넣는다.
 */
export function billingHttpError(error: unknown): unknown {
  if (!(error instanceof SourceHttpError)) return error
  if (error.status === 401 || error.status === 403)
    return new SourceConnectorError(
      'SOURCE_ACCESS_DENIED',
      `공급업체가 인증을 거부했다(${error.status}). 관리자 키와 권한을 확인한다.`,
      false,
    )
  return error
}

/** 객체이면 반환하고, 아니면 구조 변경 오류다. */
export function recordOf(value: unknown, what: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw structureChanged(`${what}이 객체가 아니다.`)
  return value as Record<string, unknown>
}

export function arrayOf(value: unknown, what: string): readonly unknown[] {
  if (!Array.isArray(value)) throw structureChanged(`${what}이 배열이 아니다.`)
  return value
}

export const optionalText = (value: unknown) => (typeof value === 'string' ? value : '')

/** 서버 등록부에서 연결의 관리자 키를 읽는다. 키가 없으면 설정 없음 오류다. */
export function requireBillingKey(options: BillingApiAdapterOptions, alias: string): string {
  const key = options.credential(alias)
  if (key === null)
    throw new SourceConnectorError(
      'SOURCE_NOT_CONFIGURED',
      '청구 연결의 관리자 키가 서버에 설정되지 않았다.',
      false,
    )
  return key
}

/** 공급업체 endpoint 1개의 요청 범위다. 키 머리글의 이름과 형식만 지정하고, 키는 임시 환경 변수로만 전달한다. */
export interface BillingEndpoint {
  readonly origin: string
  readonly path: string
  readonly credential: { readonly header: string; readonly scheme?: 'Bearer' }
  readonly headers?: SourceEndpoint['headers']
}

/**
 * 공급업체 JSON 1쪽을 요청한다. 등록한 origin과 경로만 요청하는 공통 HTTP 클라이언트를 사용하고, HTTP 실패는 키를
 * 드러내지 않는 수집 오류로 바꾼다. 응답 본문이 객체가 아니면 구조 변경 오류다.
 */
export async function getBillingJson(
  options: BillingApiAdapterOptions,
  key: string,
  endpoint: BillingEndpoint,
  query: URLSearchParams,
): Promise<{ readonly response: SourceResponse; readonly body: Record<string, unknown> }> {
  const client = new SourceHttpClient(
    {
      origin: endpoint.origin,
      pathPrefixes: [endpoint.path],
      credential: { ...endpoint.credential, envVar: BILLING_KEY_ENV },
      ...(endpoint.headers === undefined ? {} : { headers: endpoint.headers }),
    },
    {
      env: { [BILLING_KEY_ENV]: key },
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      ...(options.lookup === undefined ? {} : { lookup: options.lookup }),
      ...(options.now === undefined ? {} : { now: options.now }),
    },
  )
  let fetched
  try {
    fetched = await client.getJson(`${endpoint.origin}${endpoint.path}?${query.toString()}`)
  } catch (error) {
    throw billingHttpError(error)
  }
  return { response: fetched.response, body: recordOf(fetched.body, '응답') }
}

/** 응답 원문과 공통 실적 행으로 수집 1쪽을 만든다. 다음 쪽은 has_more와 next_page가 모두 있을 때만 요청한다. */
export function billingPage(
  response: SourceResponse,
  body: Record<string, unknown>,
  rows: readonly RawBillingRow[],
): BillingApiPage {
  return {
    evidenceUrl: response.evidenceUrl,
    bytes: response.bytes,
    observedAt: response.observedAt,
    metadata: response.metadata,
    rows,
    nextPage: body.has_more === true && typeof body.next_page === 'string' ? body.next_page : null,
  }
}
