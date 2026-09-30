import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceConnector,
  type SourceFxRow,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { isRecord, sourceText } from '../source-rows'

export const FRANKFURTER_RATES_URL = 'https://api.frankfurter.dev/v2/rates'
export const FRANKFURTER_ECB_PARSER_VERSION = 'frankfurter-ecb/1'
/** 요청 기간(일)이다. 휴일과 수집 실패로 빠진 기준일을 다음 수집에서 채운다. */
export const FX_LOOKBACK_DAYS = 14

const DAY_MS = 86_400_000
const CURRENCY_PATTERN = /^[A-Z]{3}$/

const utcDate = (date: Date) => date.toISOString().slice(0, 10)

/**
 * ECB 전용 USD→KRW 환율의 요청 주소다. providers=ECB가 없으면 Frankfurter가 여러 제공자를 혼합한 값을 반환하고, 응답에는
 * 제공자 필드가 없으므로, ECB 기준은 요청 주소로만 보장한다. 기간은 UTC 날짜 기준 최근 14일이다.
 */
export function frankfurterEcbUrl(today: Date): string {
  const query = new URLSearchParams({
    base: 'USD',
    quotes: 'KRW',
    providers: 'ECB',
    from: utcDate(new Date(today.getTime() - FX_LOOKBACK_DAYS * DAY_MS)),
    to: utcDate(today),
  })
  return `${FRANKFURTER_RATES_URL}?${query.toString()}`
}

/**
 * Frankfurter v2의 ECB 전용 환율을 읽는다(2C 6-1, D4). 원문의 기준일(date)은 ECB 영업일이며, 주말·휴일을 요청해도 직전
 * 영업일을 반환하므로, 요청 날짜로 바꾸지 않고 원문 날짜를 기록한다. 환율은 JSON 숫자의 10진 원문을 유지하고, 방향·값·
 * 기준일의 검증은 정규화(UC28)가 수행한다.
 */
export class FrankfurterEcbConnector implements SourceConnector {
  readonly parserVersion = FRANKFURTER_ECB_PARSER_VERSION

  constructor(
    private readonly http: SourceHttpClient,
    private readonly today: () => Date = () => new Date(),
  ) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError(
        'SOURCE_CURSOR_INVALID',
        'Frankfurter 환율은 한 페이지이므로 커서를 사용하지 않는다.',
        false,
      )
    const { response, body } = await this.http.getJson(frankfurterEcbUrl(this.today()))
    if (!Array.isArray(body))
      throw new SourceConnectorError(
        'SOURCE_STRUCTURE_CHANGED',
        'Frankfurter 응답이 환율 목록(배열)이 아니다.',
        false,
      )
    if (body.length === 0)
      throw new SourceConnectorError(
        'SOURCE_EMPTY_RESPONSE',
        'Frankfurter 환율 목록이 비어 있다.',
        false,
      )

    const fxRows: SourceFxRow[] = []
    const skipped: SkippedSourceItem[] = []
    body.forEach((item: unknown, index) => {
      const location = `[${index}]`
      const rate = isRecord(item) ? sourceText(item.rate) : ''
      if (
        !isRecord(item) ||
        typeof item.date !== 'string' ||
        typeof item.base !== 'string' ||
        typeof item.quote !== 'string' ||
        !CURRENCY_PATTERN.test(item.base) ||
        !CURRENCY_PATTERN.test(item.quote) ||
        rate === ''
      ) {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      fxRows.push({
        location,
        provider: 'ECB',
        base: item.base,
        quote: item.quote,
        rate,
        date: item.date,
      })
    })

    return {
      evidence: {
        sourceUrl: response.evidenceUrl,
        contentType: 'application/json',
        bytes: response.bytes,
        observedAt: response.observedAt,
        metadata: response.metadata,
      },
      rows: [],
      fxRows,
      skipped,
      nextCursor: null,
    }
  }
}
