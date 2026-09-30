import {
  SourceConnectorError,
  type SourceConnector,
} from '@/application/platform/ports/source-connector'
import {
  SourceHttpClient,
  SourceHttpError,
  type FetchLike,
} from '@/infrastructure/ingestion/http/source-http-client'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'

export interface ContractResponse {
  readonly body: string | Uint8Array
  readonly contentType: string
}

/** 커넥터 1개의 계약 시험 입력이다. 응답은 저장한 실제 원문(fixture)을 사용한다. */
export interface ConnectorContractCase {
  /** 서버 등록부의 커넥터 종류다. 요청 범위는 등록부의 값만 사용한다. */
  readonly connectorType: string
  readonly create: (http: SourceHttpClient) => SourceConnector
  /** 요청 주소별 응답이다. */
  readonly responses: (url: string) => ContractResponse
  /** 구조가 다른 응답이다. 커넥터는 페이지를 만들지 않고 구조 변경으로 거부해야 한다. */
  readonly broken: ContractResponse
  /** 페이지 수 한도다. 기본값은 50이다. */
  readonly maxPages?: number
  /** 커넥터가 원문 수치를 반올림해 기록하는 소수 자릿수다. 예를 들어 InferenceX 측정값은 6자리다. */
  readonly roundedDigits?: number
  /** 커넥터가 원문 수치에 곱하는 단위 환산 계수다. 예를 들어 1토큰당 센트를 100만 토큰당 USD로 바꾸면 10000이다. */
  readonly unitScales?: readonly number[]
}

const STRUCTURE_ERRORS = new Set(['SOURCE_STRUCTURE_CHANGED', 'SOURCE_INVALID_JSON'])
const NUMBER = /-?\d[\d,]*(?:\.\d+)?(?:[eE][-+]?\d+)?/g

const bytesOf = (body: string | Uint8Array) =>
  typeof body === 'string' ? new TextEncoder().encode(body) : body

/** 부동소수점 곱셈의 오차를 지우고 비교하려고 유효 숫자 12자리로 맞춘다. */
const comparable = (value: number) => Number(value.toPrecision(12))

/**
 * 원문에 적힌 숫자의 집합이다. 천 단위 쉼표는 제거하고, 자릿수를 지정하면 반올림한 값도 포함한다. 또한 단위 환산
 * 계수를 지정하면 원문 수치에 계수를 곱한 값도 포함한다.
 */
function numbersIn(
  bytes: Uint8Array,
  roundedDigits?: number,
  unitScales: readonly number[] = [],
): ReadonlySet<number> {
  const text = new TextDecoder().decode(bytes)
  const values = [...text.matchAll(NUMBER)].map(([token]) => Number(token.replaceAll(',', '')))
  return new Set(
    [
      ...values,
      ...(roundedDigits === undefined
        ? []
        : values.map((value) => Number(value.toFixed(roundedDigits)))),
      ...unitScales.flatMap((scale) => values.map((value) => value * scale)),
    ].map(comparable),
  )
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.byteLength === right.byteLength && left.every((value, index) => value === right[index])
  )
}

/** 등록부의 요청 범위와 저장한 응답으로 HTTP 클라이언트를 만든다. responses는 받은 원문 바이트를 순서대로 기록한다. */
export function contractClient(connectorType: string, respond: (url: string) => ContractResponse) {
  const endpoint = sourceEndpointOf(connectorType)
  if (endpoint === null) throw new Error(`등록부에 없는 커넥터 종류다: ${connectorType}`)
  const responses: Uint8Array[] = []
  const fetch: FetchLike = async (url) => {
    const { body, contentType } = respond(url)
    const bytes = bytesOf(body)
    responses.push(bytes)
    return new Response(new Blob([bytes.slice()]), {
      status: 200,
      headers: { 'content-type': contentType },
    })
  }
  const http = new SourceHttpClient(endpoint, {
    fetch,
    lookup: async () => ['93.184.216.34'],
    now: () => new Date('2026-09-30T00:00:00.000Z'),
  })
  return { http, responses }
}

/**
 * 수집 커넥터의 공통 계약을 확인하고, 위반 목록을 반환한다(2D 7-1). 규칙은 4가지다. 첫째, 등록부의 origin과 경로만
 * 요청한다. 둘째, 페이지 근거는 받은 원문 바이트와 같다. 셋째, 가격 행의 단가·선납액과 측정 행의 측정값은 원문에 적힌
 * 숫자다(원문에 없는 값을 만들지 않는다). 넷째, 구조가 다른 응답은 페이지를 만들지 않고 구조 변경으로 거부한다. 또한
 * 페이지 커서는 한도 안에서 끝나야 한다.
 */
export async function contractViolations(contract: ConnectorContractCase): Promise<string[]> {
  const violations: string[] = []
  const { http, responses } = contractClient(contract.connectorType, contract.responses)
  const connector = contract.create(http)
  const maxPages = contract.maxPages ?? 50
  let cursor: string | null = null
  let rowCount = 0
  for (let index = 0; index < maxPages; index += 1) {
    let page
    try {
      page = await connector.fetchPage(cursor)
    } catch (error) {
      if (error instanceof SourceHttpError && error.code === 'SOURCE_URL_NOT_ALLOWED')
        return [...violations, `REQUEST_REJECTED:${error.code}`]
      throw error
    }
    const raw = responses.at(-1)
    if (raw === undefined || !sameBytes(page.evidence.bytes, raw))
      violations.push(`EVIDENCE_NOT_RAW:${index}`)
    const numbers = numbersIn(raw ?? new Uint8Array(), contract.roundedDigits, contract.unitScales)
    const check = (location: string, field: string, value: string | undefined) => {
      if (value !== undefined && !numbers.has(comparable(Number(value))))
        violations.push(`VALUE_NOT_IN_SOURCE:${location}:${field}`)
    }
    rowCount += page.rows.length + (page.benchmarkRows?.length ?? 0)
    for (const row of page.rows) {
      const location = row.location ?? String(row.rowNumber)
      check(location, 'rate', row.values.rate)
      check(location, 'upfrontAmount', row.upfrontAmount)
    }
    for (const item of page.benchmarkRows ?? []) {
      check(item.location, 'tputPerGpu', item.row.tputPerGpu.toString())
      check(item.location, 'meanInteractivity', item.row.meanInteractivity?.toString())
    }
    cursor = page.nextCursor
    if (cursor === null) break
    if (index === maxPages - 1) violations.push(`PAGES_NOT_FINISHED:${maxPages}`)
  }

  // 행이 없으면 규칙을 확인하지 못하므로, 저장한 원문에서 행을 1개 이상 만들어야 한다.
  if (rowCount === 0) violations.push('NO_ROWS')

  const broken = contractClient(contract.connectorType, () => contract.broken)
  try {
    await contract.create(broken.http).fetchPage(null)
    violations.push('BROKEN_RESPONSE_ACCEPTED')
  } catch (error) {
    if (!(error instanceof SourceConnectorError) || !STRUCTURE_ERRORS.has(error.code))
      violations.push(
        `BROKEN_RESPONSE_ERROR:${error instanceof SourceConnectorError ? error.code : 'UNKNOWN'}`,
      )
  }
  return violations
}
