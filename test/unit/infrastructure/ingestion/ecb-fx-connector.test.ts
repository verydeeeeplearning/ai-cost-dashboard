import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { normalizeFxRows } from '@/application/platform/catalog/normalize-fx-rows'
import {
  SourceConnectorError,
  type SourceFxRow,
} from '@/application/platform/ports/source-connector'
import {
  FRANKFURTER_ECB_PARSER_VERSION,
  FrankfurterEcbConnector,
  frankfurterEcbUrl,
} from '@/infrastructure/ingestion/fx/frankfurter-ecb-connector'
import {
  SourceHttpClient,
  type FetchLike,
} from '@/infrastructure/ingestion/http/source-http-client'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'

/** 2026-09-30에 조회한 Frankfurter v2의 ECB 전용 USD/KRW 응답이다(from 2026-09-20, to 2026-09-30). */
const RANGE = readFileSync('test/support/ingestion/fx/frankfurter-ecb-usd-krw-range.json', 'utf8')
/** 일요일(2026-09-27)을 요청한 응답이다. 기준일은 직전 영업일(2026-09-25)이다. */
const WEEKEND = readFileSync(
  'test/support/ingestion/fx/frankfurter-ecb-usd-krw-weekend.json',
  'utf8',
)
const TODAY = new Date('2026-10-01T00:05:00.000Z')

function connector(body: string, init: ResponseInit = {}) {
  const fetch = vi.fn<FetchLike>(
    async () =>
      new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
        ...init,
      }),
  )
  const http = new SourceHttpClient(sourceEndpointOf('frankfurter-ecb-rates')!, {
    fetch,
    lookup: async () => ['104.21.0.1'],
    now: () => TODAY,
  })
  return { fetch, connector: new FrankfurterEcbConnector(http, () => TODAY) }
}

const row = (values: Partial<SourceFxRow>): SourceFxRow => ({
  location: '[0]',
  provider: 'ECB',
  base: 'USD',
  quote: 'KRW',
  rate: '1355.4',
  date: '2026-09-30',
  ...values,
})

describe('Frankfurter ECB 환율 수집(2C 6-1)', () => {
  it('ECB 전용·USD 기준·KRW 대상의 최근 14일 주소 1개를 요청하고, 원문 바이트와 기준일별 행을 반환한다', async () => {
    // Arrange
    const { fetch, connector: ecb } = connector(RANGE)

    // Act
    const page = await ecb.fetchPage(null)

    // Assert
    const requested = new URL(fetch.mock.calls[0]![0] as string)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(requested.origin + requested.pathname).toBe('https://api.frankfurter.dev/v2/rates')
    expect(Object.fromEntries(requested.searchParams)).toEqual({
      base: 'USD',
      quotes: 'KRW',
      providers: 'ECB',
      from: '2026-09-17',
      to: '2026-10-01',
    })
    expect(ecb.parserVersion).toBe(FRANKFURTER_ECB_PARSER_VERSION)
    expect(new TextDecoder().decode(page.evidence.bytes)).toBe(RANGE)
    expect(page.rows).toEqual([])
    expect(page.nextCursor).toBeNull()
    expect(page.fxRows).toHaveLength(9)
    expect(page.fxRows![8]).toEqual({
      location: '[8]',
      provider: 'ECB',
      base: 'USD',
      quote: 'KRW',
      rate: '1355.4',
      date: '2026-09-30',
    })
  })

  it('주말을 요청한 응답도 원문의 실제 기준일(직전 영업일)을 그대로 기록한다', async () => {
    // Act
    const page = await connector(WEEKEND).connector.fetchPage(null)

    // Assert
    expect(page.fxRows!.map(({ date, rate }) => [date, rate])).toEqual([['2026-09-25', '1355.05']])
  })

  it('숫자 환율은 JSON의 10진 원문을 유지하고, 2진 부동소수점으로 바꾸지 않는다', async () => {
    // Act
    const page = await connector(
      '[{"date":"2026-09-30","base":"USD","quote":"KRW","rate":1355.40},{"date":"2026-09-29","base":"USD","quote":"KRW","rate":1353.3600000000000001}]',
    ).connector.fetchPage(null)

    // Assert
    expect(page.fxRows!.map(({ rate }) => rate)).toEqual(['1355.40', '1353.3600000000000001'])
  })

  it('필수 값이 없는 행은 제외 사유를 기록하고, 목록이 아니거나 비어 있으면 후보를 만들지 않는다', async () => {
    // Act
    const page = await connector(
      '[{"date":"2026-09-30","base":"USD","quote":"KRW"},"x",{"date":"2026-09-29","base":"USD","quote":"KRW","rate":1353.36}]',
    ).connector.fetchPage(null)
    const structure = connector('{"rates":{}}').connector.fetchPage(null)
    const empty = connector('[]').connector.fetchPage(null)

    // Assert
    expect(page.skipped).toEqual([
      { location: '[0]', code: 'SOURCE_ROW_MALFORMED' },
      { location: '[1]', code: 'SOURCE_ROW_MALFORMED' },
    ])
    expect(page.fxRows).toHaveLength(1)
    await expect(structure).rejects.toMatchObject({ code: 'SOURCE_STRUCTURE_CHANGED' })
    await expect(empty).rejects.toMatchObject({ code: 'SOURCE_EMPTY_RESPONSE' })
  })

  it('커서를 사용하지 않는다', async () => {
    // Act
    const result = connector(RANGE).connector.fetchPage('next')

    // Assert
    await expect(result).rejects.toBeInstanceOf(SourceConnectorError)
  })

  it('요청 주소의 기간은 UTC 날짜 기준이며, 등록부의 요청 범위 안에 있다', () => {
    // Act
    const url = frankfurterEcbUrl(new Date('2026-03-01T23:59:59.000Z'))

    // Assert
    expect(url).toBe(
      'https://api.frankfurter.dev/v2/rates?base=USD&quotes=KRW&providers=ECB&from=2026-02-15&to=2026-03-01',
    )
    expect(sourceEndpointOf('frankfurter-ecb-rates')).toMatchObject({
      origin: 'https://api.frankfurter.dev',
      pathPrefixes: ['/v2/rates'],
    })
  })
})

describe('환율 행의 정규화(2C 6-1)', () => {
  it('ECB USD→KRW 행은 논리 키 fx:USD:KRW와 값·기준일·제공자를 가진 fx 후보가 된다', async () => {
    // Arrange
    const page = await connector(RANGE).connector.fetchPage(null)

    // Act
    const candidates = normalizeFxRows(page.fxRows!, { today: '2026-10-01' })

    // Assert
    expect(candidates).toHaveLength(9)
    expect(candidates[8]).toEqual({
      logicalKey: 'fx:USD:KRW',
      payload: { from: 'USD', to: 'KRW', rate: '1355.4', asOf: '2026-09-30', provider: 'ECB' },
      issues: [],
      rowLocation: '[8]',
    })
  })

  it('10진 원문의 끝자리 0은 정규화해, 같은 값이면 같은 원문(payload)이 된다', () => {
    // Act
    const [candidate] = normalizeFxRows([row({ rate: '1355.40' })], { today: '2026-10-01' })

    // Assert
    expect(candidate!.payload.rate).toBe('1355.4')
  })

  it('역방향(KRW→USD)과 다른 통화는 FX_DIRECTION_UNEXPECTED로 발행을 막는다', () => {
    // Act
    const candidates = normalizeFxRows(
      [
        row({ base: 'KRW', quote: 'USD', rate: '0.00074' }),
        row({ location: '[1]', quote: 'JPY', rate: '150.1' }),
      ],
      { today: '2026-10-01' },
    )

    // Assert
    expect(candidates.map(({ issues }) => issues.map(({ code }) => code))).toEqual([
      ['FX_DIRECTION_UNEXPECTED'],
      ['FX_DIRECTION_UNEXPECTED'],
    ])
    expect(candidates[0]!.issues[0]!.severity).toBe('blocking')
  })

  it('0, 음수, 10진 표기가 아닌 환율은 FX_RATE_INVALID로 발행을 막는다', () => {
    // Act
    const candidates = normalizeFxRows(
      ['0', '-1355', '1.3e3', ''].map((rate, index) =>
        row({ location: `[${index}]`, rate, date: `2026-09-2${index}` }),
      ),
      { today: '2026-10-01' },
    )

    // Assert
    expect(candidates.map(({ issues }) => issues.map(({ code }) => code))).toEqual([
      ['FX_RATE_INVALID'],
      ['FX_RATE_INVALID'],
      ['FX_RATE_INVALID'],
      ['FX_RATE_INVALID'],
    ])
    expect(candidates[2]!.payload.rate).toBe('1.3e3')
  })

  it('형식이 틀리거나 없는 날짜와 수집일보다 뒤의 기준일은 FX_DATE_INVALID로 발행을 막는다', () => {
    // Act
    const candidates = normalizeFxRows(
      ['2026-09-31', '2026/09/30', '2026-10-02', '2026-10-01'].map((date, index) =>
        row({ location: `[${index}]`, date }),
      ),
      { today: '2026-10-01' },
    )

    // Assert
    expect(candidates.map(({ issues }) => issues.map(({ code }) => code))).toEqual([
      ['FX_DATE_INVALID'],
      ['FX_DATE_INVALID'],
      ['FX_DATE_INVALID'],
      [],
    ])
  })

  it('같은 기준일의 같은 값은 1개만 남기고, 다른 값이 있으면 모든 행에 SOURCE_DUPLICATE_ROW를 기록한다', () => {
    // Act
    const same = normalizeFxRows([row({}), row({ location: '[1]', rate: '1355.40' })], {
      today: '2026-10-01',
    })
    const conflicting = normalizeFxRows([row({}), row({ location: '[1]', rate: '1356' })], {
      today: '2026-10-01',
    })

    // Assert
    expect(same).toHaveLength(1)
    expect(conflicting.map(({ issues }) => issues.map(({ code }) => code))).toEqual([
      ['SOURCE_DUPLICATE_ROW'],
      ['SOURCE_DUPLICATE_ROW'],
    ])
  })
})
