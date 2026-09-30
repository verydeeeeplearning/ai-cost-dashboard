import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { decodeEntities, dollarAmountOf, fetchHtml } from '../html/html-page'
import { GpuOffers, gpuRentalRow, hardwareIdOf } from './gpu-rows'

export const COREWEAVE_PRICING_URL = 'https://www.coreweave.com/pricing'
export const COREWEAVE_PARSER_VERSION = 'coreweave-pricing-html/1'

const PRODUCT = /data-product="([a-z0-9-]+)"[^>]*class="table-model-name">([^<]+)<\/h3>/
const GRID_GPUS =
  /data-product="([a-z0-9-]+)"[^>]*class="table-model-name">[^<]+<\/h3>\s*<\/div>\s*<div class="table-v2-cell"><div>(\d{1,3})\b/g

/**
 * CoreWeave 가격 페이지의 GPU 인스턴스 온디맨드 가격을 읽는다(2D 7-3). 가격은 인스턴스 기준(HGX 8개, NVL72는 4개)이며,
 * GPU 수는 같은 페이지의 사양 표에서 읽는다. 온디맨드 가격이 없는 제품(영업 문의)은 제외하고, 스팟·예약 가격은
 * 읽지 않는다.
 */
export class CoreWeavePricingConnector implements SourceConnector {
  readonly parserVersion = COREWEAVE_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'CoreWeave')
    const { html, evidence } = await fetchHtml(this.http, COREWEAVE_PRICING_URL)
    const gpusByProduct = new Map<string, string>()
    for (const [, product, gpus] of html.matchAll(GRID_GPUS))
      if (!gpusByProduct.has(product!)) gpusByProduct.set(product!, gpus!)
    const offers = new GpuOffers()
    html
      .split('table-cell-column-left')
      .slice(1)
      .forEach((card, index) => {
        const location = `card[${index}]`
        const product = PRODUCT.exec(card)
        if (product === null) return
        const name = decodeEntities(product[2]!).trim()
        const hardwareId = hardwareIdOf(name, { requireSxm: true })
        if (hardwareId === null) return offers.skip(location, 'HARDWARE_NOT_REGISTERED')
        const onDemand =
          /class="instance-price">On-Demand Price:\s*([\s\S]*?)<\/span>\s*\/\s*Hour/.exec(card)
        const rate = onDemand === null ? null : dollarAmountOf(onDemand[1]!.replace(/<[^>]+>/g, ''))
        if (rate === null) return offers.skip(location, 'CONTACT_SALES')
        const gpus = gpusByProduct.get(product[1]!)
        if (gpus === undefined) return offers.skip(location, 'SOURCE_ROW_MALFORMED')
        offers.add(
          gpuRentalRow({
            provider: 'CoreWeave',
            channel: 'coreweave',
            hardwareId,
            product: product[1]!,
            rate,
            term: 'on_demand',
            gpusPerUnit: gpus,
            sourceRef: `${COREWEAVE_PRICING_URL}#${product[1]!}`,
            location,
          }),
        )
      })
    return offers.page(evidence, 'CoreWeave')
  }
}
