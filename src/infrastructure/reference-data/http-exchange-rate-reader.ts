import { z } from 'zod'
import type { FxRevisionDto } from '@/application/platform/dtos/exchange-rates'
import type { JsonFetcher } from './http-reference-data'

/** 문맥 막대가 읽는 공개 환율 경로(L1)다. 최근 개정 10개만 읽는다. */
export const EXCHANGE_RATES_PATH = '/api/exchange-rates?from=USD&to=KRW&limit=10'

const itemSchema = z.object({
  revisionId: z.string(),
  from: z.string(),
  to: z.string(),
  rate: z.string(),
  asOf: z.string(),
  provider: z.string(),
  scope: z.enum(['public', 'organization']),
  createdAt: z.string(),
  stale: z.boolean(),
})
const responseSchema = z.object({ items: z.array(itemSchema) })

/**
 * 공개 fx 개정을 HTTP로 읽는다(2C 6-4). 조회 결과는 선택지로만 사용하며, 이미 입력에 고정한 환율을 바꾸지 않는다. 실패
 * 응답과 형식이 다른 응답은 예외로 알리므로, 화면은 조회 실패를 표시하고 현재 선택을 유지한다.
 */
export class HttpExchangeRateReader {
  constructor(private readonly fetchJson: JsonFetcher) {}

  async list(): Promise<readonly FxRevisionDto[]> {
    const response = await this.fetchJson(EXCHANGE_RATES_PATH)
    if (response.status !== 200) throw new Error(`환율 조회가 실패했다(${response.status}).`)
    const parsed = responseSchema.safeParse(response.body)
    if (!parsed.success) throw new Error('환율 조회 응답의 형식이 다르다.')
    return parsed.data.items
  }
}
