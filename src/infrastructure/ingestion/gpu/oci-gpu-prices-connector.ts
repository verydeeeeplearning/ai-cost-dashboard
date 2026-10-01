import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import { GLOBAL_PRICE_REGION } from '@/domain/services/gpu-price-selection'
import type { SourceHttpClient } from '../http/source-http-client'
import { fetchModelList, requireFirstPage } from '../inference/model-list'
import { OCI_PRODUCTS_URL } from '../oci/oci-generative-ai-connector'
import { isRecord, sourceText } from '../source-rows'
import { decimalTextOf } from '../units/source-units'
import { GpuOffers, gpuRentalRow, jsonEvidence } from './gpu-rows'

export const OCI_GPU_PARSER_VERSION = 'oci-gpu-prices/1'

/**
 * OCI GPU 제품 이름의 마지막 구간과 등록 하드웨어의 대응이다. OCI 공개 가격은 GPU 1개 시간당 가격이다. H100T,
 * A10, L40S처럼 등록하지 않은 GPU와 A100 40GB 제품은 대응하지 않는다.
 */
const OCI_GPUS: Readonly<Record<string, string>> = {
  H100: 'h100',
  H200: 'h200',
  B200: 'b200',
  B300: 'b300',
  GB200: 'gb200',
  GB300: 'gb300',
  MI300X: 'mi300x',
  MI355X: 'mi355x',
  'A100 - v2': 'a100',
}

/**
 * OCI 가격 목록의 GPU 시간당 가격을 읽는다(2D 7-3). 'Compute - GPU - H100' 형식의 제품만 읽고, NVIDIA AI Enterprise
 * 같은 소프트웨어 사용료와 Cloud@Customer 제품은 제외한다. OCI 공개 가격은 모든 상용 리전에 같으므로, 리전을 모든
 * 지역 공통 가격(global)으로 기록한다(아시아 가격 3단계).
 */
export class OciGpuPricesConnector implements SourceConnector {
  readonly parserVersion = OCI_GPU_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'OCI')
    const { response, models: items } = await fetchModelList(
      this.http,
      OCI_PRODUCTS_URL,
      'items',
      'OCI',
    )
    const offers = new GpuOffers()
    items.forEach((item: unknown, index) => {
      const location = `items[${index}]`
      if (!isRecord(item) || item.metricName !== 'GPU Per Hour') return
      const name = typeof item.displayName === 'string' ? item.displayName : ''
      if (/NVIDIA AI Enterprise|Cloud@Customer/.test(name))
        return offers.skip(location, 'PRICE_TYPE_NOT_SUPPORTED')
      const gpu = /\bCompute\s*-\s*GPU\s*-\s*(.+)$/.exec(name)?.[1]?.trim() ?? ''
      const hardwareId = OCI_GPUS[gpu]
      if (hardwareId === undefined) return offers.skip(location, 'HARDWARE_NOT_REGISTERED')
      const localizations = Array.isArray(item.currencyCodeLocalizations)
        ? item.currencyCodeLocalizations
        : []
      const usd = localizations.find((entry) => isRecord(entry) && entry.currencyCode === 'USD')
      const prices = isRecord(usd) && Array.isArray(usd.prices) ? usd.prices : []
      const payg = prices.filter((price) => isRecord(price) && price.model === 'PAY_AS_YOU_GO')
      const rate =
        payg.length === 1 && isRecord(payg[0]) ? decimalTextOf(sourceText(payg[0].value)) : null
      if (rate === null) return offers.skip(location, 'SOURCE_ROW_MALFORMED')
      const partNumber = typeof item.partNumber === 'string' ? item.partNumber : ''
      offers.add(
        gpuRentalRow({
          provider: 'Oracle OCI',
          channel: 'oci_compute',
          hardwareId,
          product: partNumber,
          rate,
          term: 'on_demand',
          region: GLOBAL_PRICE_REGION,
          sourceRef: `${OCI_PRODUCTS_URL}#${partNumber}`,
          location,
        }),
      )
    })
    return offers.page(jsonEvidence(response), 'OCI')
  }
}
