import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { fetchHtml, htmlStructureChanged, htmlTextLines } from '../html/html-page'
import { GpuOffers, gpuRentalRow, hardwareIdOf } from './gpu-rows'

export const NEBIUS_PRICING_URL = 'https://nebius.com/prices'
export const NEBIUS_PARSER_VERSION = 'nebius-prices-html/1'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** 'October 1, 2026'을 YYYY-MM-DD로 바꾼다. 없는 날짜는 null이다. */
function dateOf(text: string): string | null {
  const match = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(text)
  const month = match === null ? -1 : MONTHS.indexOf(match[1]!)
  if (match === null || month < 0) return null
  const date = new Date(Date.UTC(Number(match[3]), month, Number(match[2])))
  return date.getUTCDate() === Number(match[2]) ? date.toISOString().slice(0, 10) : null
}

/** 고정 금액 칸이다. 'from $1.55' 같은 시작가와 'Contact us'는 null이다. */
const fixedAmount = (cell: string) => /^\$(\d{1,4}(?:\.\d{1,4})?)$/.exec(cell)?.[1] ?? null

/**
 * Nebius 가격 페이지의 GPU 온디맨드 가격(GPU 1개 시간당)을 읽는다(2D 7-3). 표는 현재 가격 열과 예고한 새 가격 열
 * ('GPU-hour (Effective October 1, 2026)')을 함께 싣는다. 따라서 현재 가격은 변경일을 적용 종료일로, 새 가격은 변경일을
 * 적용 시작일로 기록한다. 영업 문의와 시작가(from) 제품, 선점형 표는 읽지 않는다.
 */
export class NebiusPricingConnector implements SourceConnector {
  readonly parserVersion = NEBIUS_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'Nebius')
    const { html, evidence } = await fetchHtml(this.http, NEBIUS_PRICING_URL)
    const lines = htmlTextLines(html)
    const header = lines.indexOf('On-demand, GPU-hour')
    const change = /^GPU-hour \(Effective (.+)\)$/.exec(lines[header + 1] ?? '')
    const changeDate = change === null ? null : dateOf(change[1]!)
    if (header < 0 || changeDate === null)
      throw htmlStructureChanged('Nebius GPU 가격 표의 열 이름이 등록한 구조와 다르다.')
    const end = lines.findIndex((line, index) => index > header && /^Preemptible\b/.test(line))
    const offers = new GpuOffers()
    for (let index = header + 2; index < (end < 0 ? lines.length : end); index += 1) {
      const name = lines[index]!
      if (!/^NVIDIA /.test(name)) continue
      const location = `L${index}`
      const [current, next] = [lines[index + 3] ?? '', lines[index + 4] ?? '']
      const hardwareId = hardwareIdOf(name, { requireSxm: true })
      if (hardwareId === null) {
        offers.skip(location, 'HARDWARE_NOT_REGISTERED')
        continue
      }
      if (/^Contact/i.test(current)) {
        offers.skip(location, 'CONTACT_SALES')
        continue
      }
      const prices = [fixedAmount(current), fixedAmount(next)]
      if (prices.some((price) => price === null)) {
        offers.skip(location, 'PRICE_TYPE_NOT_SUPPORTED')
        continue
      }
      const common = {
        provider: 'Nebius',
        channel: 'nebius',
        hardwareId,
        product: name,
        term: 'on_demand' as const,
        sourceRef: `${NEBIUS_PRICING_URL}#${hardwareId}`,
        location,
      }
      offers.add(gpuRentalRow({ ...common, rate: prices[0]!, effectiveUntil: changeDate }))
      offers.add(gpuRentalRow({ ...common, rate: prices[1]!, effectiveFrom: changeDate }))
    }
    return offers.page(evidence, 'Nebius')
  }
}
