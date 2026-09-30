import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { fetchHtml, htmlStructureChanged, htmlTextLines } from '../html/html-page'
import { GpuOffers, gpuRentalRow, hardwareIdOf } from './gpu-rows'

export const CRUSOE_PRICING_URL = 'https://www.crusoe.ai/cloud/pricing'
export const CRUSOE_PARSER_VERSION = 'crusoe-pricing-html/1'

const PRICE_CELL = /^(?:\$(\d{1,4}(?:\.\d{1,4})?)\/GPU-hr|Contact sales)$/

/**
 * Crusoe 가격 페이지의 GPU 온디맨드 가격(GPU 1개 시간당)을 읽는다(2D 7-3). 표는 'GPU model, On-demand, Current spot'
 * 열이며, GPU 이름 뒤에 메모리와 형태(HGX, SXM, PCIe) 줄이 온다. 따라서 이름과 형태를 합쳐 등록 하드웨어를 확인한다.
 * 영업 문의 제품은 제외하고, 스팟 가격은 읽지 않는다.
 */
export class CrusoePricingConnector implements SourceConnector {
  readonly parserVersion = CRUSOE_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'Crusoe')
    const { html, evidence } = await fetchHtml(this.http, CRUSOE_PRICING_URL)
    const lines = htmlTextLines(html)
    const header = lines.findIndex(
      (line, index) =>
        line === 'GPU model' &&
        lines[index + 1] === 'On-demand' &&
        lines[index + 2] === 'Current spot',
    )
    if (header < 0)
      throw htmlStructureChanged('Crusoe GPU 가격 표의 열 이름이 등록한 구조와 다르다.')
    const offers = new GpuOffers()
    let index = header + 3
    while (index < lines.length && /^(NVIDIA|AMD) /.test(lines[index]!)) {
      const location = `L${index}`
      const descriptors: string[] = []
      let cursorLine = index
      while (cursorLine < lines.length && !PRICE_CELL.test(lines[cursorLine]!))
        descriptors.push(lines[cursorLine++]!)
      const onDemand = PRICE_CELL.exec(lines[cursorLine] ?? '')
      // 가격 칸 2개(온디맨드, 스팟) 뒤에 다음 GPU 행이 온다.
      index = cursorLine + 2
      const name = descriptors.join(' ')
      const hardwareId = hardwareIdOf(name, { requireSxm: true })
      if (hardwareId === null) {
        offers.skip(location, 'HARDWARE_NOT_REGISTERED')
        continue
      }
      const rate = onDemand?.[1]
      if (rate === undefined) {
        offers.skip(location, 'CONTACT_SALES')
        continue
      }
      offers.add(
        gpuRentalRow({
          provider: 'Crusoe',
          channel: 'crusoe',
          hardwareId,
          product: name,
          rate,
          term: 'on_demand',
          sourceRef: `${CRUSOE_PRICING_URL}#${hardwareId}`,
          location,
        }),
      )
    }
    return offers.page(evidence, 'Crusoe')
  }
}
