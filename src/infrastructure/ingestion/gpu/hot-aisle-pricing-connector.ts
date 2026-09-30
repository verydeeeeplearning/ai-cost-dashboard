import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { fetchHtml, htmlTextLines } from '../html/html-page'
import { GpuOffers, gpuRentalRow } from './gpu-rows'

export const HOT_AISLE_PRICING_URL = 'https://hotaisle.xyz/pricing'
export const HOT_AISLE_PARSER_VERSION = 'hot-aisle-pricing-html/1'

/**
 * Hot Aisle 가격 페이지의 MI300X 가격(GPU 1개 시간당)을 읽는다(2D 7-3). 가격 줄('$2.99/GPU/hr')의 앞뒤 줄에 MI300X
 * 표기가 있는 가격만 읽는다. 가상 머신과 8개 베어메탈은 모두 GPU 1개 가격이라 발행 논리 키가 같으므로, 먼저 나오는
 * 가상 머신 가격을 기록하고 베어메탈은 DUPLICATE_OFFER로 제외한다.
 */
export class HotAislePricingConnector implements SourceConnector {
  readonly parserVersion = HOT_AISLE_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'Hot Aisle')
    const { html, evidence } = await fetchHtml(this.http, HOT_AISLE_PRICING_URL)
    const lines = htmlTextLines(html)
    const offers = new GpuOffers()
    lines.forEach((line, index) => {
      const rate = /^\$(\d{1,4}(?:\.\d{1,4})?)\/GPU\/hr$/.exec(line)?.[1]
      if (rate === undefined) return
      const nearby = lines.slice(Math.max(0, index - 3), index + 2).join(' ')
      if (!/\bMI300X\b/i.test(nearby)) {
        offers.skip(`L${index}`, 'HARDWARE_NOT_REGISTERED')
        return
      }
      offers.add(
        gpuRentalRow({
          provider: 'Hot Aisle',
          channel: 'hot_aisle',
          hardwareId: 'mi300x',
          product: 'MI300X',
          rate,
          term: 'on_demand',
          sourceRef: `${HOT_AISLE_PRICING_URL}#mi300x`,
          location: `L${index}`,
        }),
      )
    })
    return offers.page(evidence, 'Hot Aisle')
  }
}
