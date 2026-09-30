import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { decodeEntities, fetchHtml } from '../html/html-page'
import { GpuOffers, gpuRentalRow, hardwareIdOf } from './gpu-rows'

export const RUNPOD_PRICING_URL = 'https://www.runpod.io/pricing'
export const RUNPOD_PARSER_VERSION = 'runpod-pricing-html/1'

/**
 * RunPod 가격 페이지의 Pod 가격(GPU 1개 시간당)을 읽는다(2D 7-3). 약관의 자동 수집 제한 조항 때문에 GraphQL API는
 * 사용하지 않고(E6), 공개 가격 페이지 1건만 요청한다. 각 GPU 항목의 Secure Cloud 가격(data-secure)만 읽고, Community
 * Cloud 가격은 개인 호스트 가격이므로 읽지 않는다. RunPod은 PCIe·NVL 제품을 이름에 표기하므로 SXM 표기를 요구하지
 * 않는다.
 */
export class RunPodPricingConnector implements SourceConnector {
  readonly parserVersion = RUNPOD_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'RunPod')
    const { html, evidence } = await fetchHtml(this.http, RUNPOD_PRICING_URL)
    const offers = new GpuOffers()
    html
      .split('gpu_collection-item')
      .slice(1)
      .forEach((item, index) => {
        const location = `item[${index}]`
        const name = /<p class="gpu_name is-pricing-page">([^<]+)<\/p>/.exec(item)?.[1]
        const secure = /data-secure="(\d{1,4}(?:\.\d{1,4})?)"/.exec(item)?.[1]
        if (name === undefined) return
        const product = decodeEntities(name).trim()
        const hardwareId = hardwareIdOf(product, { requireSxm: false })
        if (hardwareId === null) return offers.skip(location, 'HARDWARE_NOT_REGISTERED')
        if (secure === undefined) return offers.skip(location, 'CONTACT_SALES')
        offers.add(
          gpuRentalRow({
            provider: 'RunPod',
            channel: 'runpod_secure',
            hardwareId,
            product,
            rate: secure,
            term: 'on_demand',
            sourceRef: `${RUNPOD_PRICING_URL}#${hardwareId}`,
            location,
          }),
        )
      })
    return offers.page(evidence, 'RunPod')
  }
}
