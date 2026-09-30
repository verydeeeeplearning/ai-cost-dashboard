import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { decodeEntities, fetchHtml } from '../html/html-page'
import { GpuOffers, STRUCK_THROUGH, gpuRentalRow, hardwareIdOf, type RentalTerm } from './gpu-rows'

export const DIGITALOCEAN_GPU_PRICING_URL = 'https://www.digitalocean.com/pricing/gpu-droplets'
export const DIGITALOCEAN_PARSER_VERSION = 'digitalocean-gpu-html/1'

/** 가격 카드의 제목, 가격 영역, 가격 설명이다. 가격 영역 다음 첫 문단이 가격의 종류를 밝힌다. */
const CARD =
  /<h3[^>]*>([^<]+)<\/h3><\/div><div class="CardPricingstyles__StyledPriceContainer[^"]*">([\s\S]*?)<p[^>]*>([^<]*)<\/p>/g
/** 가격 설명과 요금 조건의 대응이다. 스팟 가격은 요금 조건이 다르므로 읽지 않는다. */
const TERMS: Readonly<Record<string, RentalTerm>> = {
  'On-Demand Price': 'on_demand',
  '12 Month Reserved Price*': 'reserved_1_year',
}

/**
 * DigitalOcean GPU Droplet 가격 페이지의 온디맨드와 12개월 예약 가격(GPU 1개 시간당)을 읽는다(2D 7-3). 12개월 예약
 * 가격은 약정 12개월의 시간당 단가로 기록한다. 원문이 취소선으로 표시한 가격은 가격을 기록하되, 현재 적용 여부를
 * 검토자가 확인하도록 경고를 남긴다.
 */
export class DigitalOceanGpuPricingConnector implements SourceConnector {
  readonly parserVersion = DIGITALOCEAN_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'DigitalOcean')
    const { html, evidence } = await fetchHtml(this.http, DIGITALOCEAN_GPU_PRICING_URL)
    const offers = new GpuOffers()
    let index = 0
    for (const [, title, price, label] of html.matchAll(CARD)) {
      const location = `card[${index++}]`
      const name = decodeEntities(title!).trim()
      const term = TERMS[decodeEntities(label!).trim()]
      if (term === undefined) continue
      const hardwareId = hardwareIdOf(name, { requireSxm: true })
      if (hardwareId === null) {
        offers.skip(location, 'HARDWARE_NOT_REGISTERED')
        continue
      }
      const amount = /\$(\d{1,4}(?:\.\d{1,4})?)<\/span><span[^>]*>\/GPU\/hour/.exec(price!)
      if (amount === null) {
        offers.skip(location, 'CONTACT_SALES')
        continue
      }
      offers.add(
        gpuRentalRow({
          provider: 'DigitalOcean',
          channel: 'digitalocean',
          hardwareId,
          product: name,
          rate: amount[1]!,
          term,
          sourceRef: `${DIGITALOCEAN_GPU_PRICING_URL}#${hardwareId}`,
          location,
          issues: /StrikeThrough/.test(price!) ? [STRUCK_THROUGH] : [],
        }),
      )
    }
    return offers.page(evidence, 'DigitalOcean')
  }
}
