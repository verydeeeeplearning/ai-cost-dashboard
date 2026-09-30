import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { dollarAmountOf, fetchHtml, htmlStructureChanged, htmlTables } from '../html/html-page'
import { GpuOffers, gpuRentalRow, type RentalTerm } from './gpu-rows'

export const GOOGLE_CLOUD_GPU_PRICING_URL =
  'https://cloud.google.com/products/compute/pricing/accelerator-optimized'
export const GOOGLE_CLOUD_PARSER_VERSION = 'google-cloud-accelerator-html/1'
/** 가격 페이지는 약 6MB이므로 등록부에서 이 출처의 응답 한도를 8MiB로 둔다. */
export const GOOGLE_CLOUD_MAX_BYTES = 8 * 1024 * 1024

/** 수집하는 머신 유형이다. 같은 하드웨어의 다른 머신 유형(예: a3-megagpu-8g)은 발행 논리 키가 같으므로 읽지 않는다. */
const MACHINES: Readonly<Record<string, string>> = {
  'a3-highgpu-8g': 'h100',
  'a3-ultragpu-8g': 'h200',
  'a4-highgpu-8g': 'b200',
  'a2-ultragpu-8g': 'a100',
}
/** 열 이름의 시작과 요금 조건이다. DWS·스팟 가격은 요금 조건이 다르므로 읽지 않는다. */
const COLUMNS: readonly (readonly [RegExp, RentalTerm])[] = [
  [/^Price \(USD\)/, 'on_demand'],
  [/^Compute Resource CUDs - 1 Year/, 'reserved_1_year'],
  [/^Compute Resource CUDs - 3 Year/, 'reserved_3_year'],
]

/**
 * Google Cloud 가속기 최적화 머신 가격 페이지의 표에서 GPU 머신의 시간당 가격을 읽는다(2D 7-3). 가격은 머신 1대 기준이며
 * 구성 칸의 GPU 수('GPUs: 8')를 구성 단위 조건으로 기록한다. 약정 사용 할인(CUD) 1년·3년 가격은 약정 기간의 시간당
 * 단가다. 표에 리전 표기가 없으므로 리전은 비워 두고, 페이지 기본 리전의 가격임을 운영 문서에 기록한다.
 */
export class GoogleCloudGpuPricingConnector implements SourceConnector {
  readonly parserVersion = GOOGLE_CLOUD_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'Google Cloud')
    const { html, evidence } = await fetchHtml(this.http, GOOGLE_CLOUD_GPU_PRICING_URL)
    const table = htmlTables(html).find(
      (rows) =>
        rows[0]?.cells[0] === 'Machine type' &&
        rows[0].cells[1] === 'GPU' &&
        rows[0].cells[2] === 'Components',
    )
    const headers = table?.[0]?.cells ?? []
    const columns = COLUMNS.map(([pattern, term]) => ({
      term,
      index: headers.findIndex((header) => pattern.test(header)),
    }))
    if (table === undefined || columns.some(({ index }) => index < 0))
      throw htmlStructureChanged('Google Cloud GPU 머신 표의 열 이름이 등록한 구조와 다르다.')
    const offers = new GpuOffers()
    table.slice(1).forEach(({ cells }, position) => {
      const machine = cells[0] ?? ''
      const hardwareId = MACHINES[machine]
      if (hardwareId === undefined) return
      const location = `row[${position + 1}]`
      const gpus = /GPUs:\s*(\d{1,2})\b/.exec(cells[2] ?? '')?.[1]
      if (gpus === undefined) return offers.skip(location, 'SOURCE_ROW_MALFORMED')
      for (const { term, index } of columns) {
        const rate = dollarAmountOf(cells[index] ?? '')
        if (rate === null) continue
        offers.add(
          gpuRentalRow({
            provider: 'Google Cloud',
            channel: 'gcp_compute',
            hardwareId,
            product: machine,
            rate,
            term,
            gpusPerUnit: gpus,
            sourceRef: `${GOOGLE_CLOUD_GPU_PRICING_URL}#${machine}`,
            location: `${location}:${term}`,
          }),
        )
      }
    })
    return offers.page(evidence, 'Google Cloud')
  }
}
