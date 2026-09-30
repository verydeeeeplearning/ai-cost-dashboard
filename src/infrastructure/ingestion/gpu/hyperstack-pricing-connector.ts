import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { fetchHtml, htmlStructureChanged, htmlTextLines } from '../html/html-page'
import { GpuOffers, gpuRentalRow, hardwareIdOf } from './gpu-rows'

export const HYPERSTACK_PRICING_URL = 'https://www.hyperstack.cloud/gpu-pricing'
export const HYPERSTACK_PARSER_VERSION = 'hyperstack-pricing-html/1'

/**
 * Hyperstack 가격 페이지의 온디맨드 가격(GPU 1개 시간당)을 읽는다(2D 7-3). 온디맨드 표는 GPU 이름, VRAM, pCPU, RAM,
 * 가격의 5칸이다. Hyperstack은 PCIe 제품을 형태 표기 없이 'NVIDIA H100'으로 적으므로 SXM 표기가 있는 제품만 등록
 * 하드웨어로 읽는다. 예약 표는 약정 기간 없이 'Starting from' 가격만 적으므로 제외한다.
 */
export class HyperstackPricingConnector implements SourceConnector {
  readonly parserVersion = HYPERSTACK_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'Hyperstack')
    const { html, evidence } = await fetchHtml(this.http, HYPERSTACK_PRICING_URL)
    const lines = htmlTextLines(html)
    const header = lines.indexOf('Pricing Per Hour')
    const reservation = lines.findIndex(
      (line, index) => index > header && line === 'Reservation' && lines[index + 1] === 'Pricing',
    )
    if (header < 0 || reservation < 0)
      throw htmlStructureChanged('Hyperstack 가격 표의 열 이름이 등록한 구조와 다르다.')
    const offers = new GpuOffers()
    for (let index = header + 1; index + 4 < reservation; index += 5) {
      const name = lines[index]!
      const location = `L${index}`
      const rate = /^\$(\d{1,4}(?:\.\d{1,4})?)$/.exec(lines[index + 4]!)?.[1]
      if (!/^NVIDIA /.test(name) || rate === undefined)
        throw htmlStructureChanged('Hyperstack 온디맨드 표의 행이 5칸 형식이 아니다.')
      const hardwareId = hardwareIdOf(name, { requireSxm: true })
      if (hardwareId === null) {
        offers.skip(location, 'HARDWARE_NOT_REGISTERED')
        continue
      }
      offers.add(
        gpuRentalRow({
          provider: 'Hyperstack',
          channel: 'hyperstack',
          hardwareId,
          product: name,
          rate,
          term: 'on_demand',
          sourceRef: `${HYPERSTACK_PRICING_URL}#${hardwareId}`,
          location,
        }),
      )
    }
    offers.skip(`L${reservation}`, 'SOURCE_TERM_UNKNOWN')
    return offers.page(evidence, 'Hyperstack')
  }
}
