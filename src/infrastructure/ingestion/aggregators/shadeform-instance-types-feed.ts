import type { AggregatorObservation } from '@/application/platform/catalog/cross-check-aggregators'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import { Decimal } from '@/domain/value-objects/decimal'
import { hardwareIdOf } from '../gpu/gpu-rows'
import type { SourceHttpClient } from '../http/source-http-client'
import { isRecord, sourceText } from '../source-rows'
import { aggregatorStructureChanged } from './aggregator-rows'

export const SHADEFORM_INSTANCE_TYPES_URL = 'https://api.shadeform.ai/v1/instances/types'

const HUNDRED = Decimal.fromInteger(100)

/**
 * Shadeform 인스턴스 유형 목록의 클라우드별 GPU 가격을 읽는다(2D 7-4). hourly_price는 인스턴스 1대의 시간당 USD
 * 센트이므로, GPU 수와 100으로 나눠 GPU 1개 시간당 USD로 바꾼다. GPU 이름과 연결 방식(예: 'H100 sxm5')으로 등록
 * 하드웨어를 확인하므로, PCIe·NVL 제품은 기록하지 않는다. 문서는 API 키를 요구하지만 2026-09-30에는 키 없이
 * 응답했으므로, 인증이 추가되면 수집 실패로 기록된다.
 */
export class ShadeformInstanceTypesFeed implements AggregatorFeed {
  readonly aggregator = 'shadeform'

  constructor(private readonly http: SourceHttpClient) {}

  async fetchObservations(): Promise<readonly AggregatorObservation[]> {
    const { body } = await this.http.getJson(SHADEFORM_INSTANCE_TYPES_URL)
    const items = isRecord(body) ? body.instance_types : undefined
    if (!Array.isArray(items)) throw aggregatorStructureChanged('Shadeform')
    const observations: AggregatorObservation[] = []
    for (const item of items) {
      if (!isRecord(item) || typeof item.cloud !== 'string') continue
      const gpuType = typeof item.gpu_type === 'string' ? item.gpu_type.replace(/_/g, ' ') : ''
      const interconnect = typeof item.interconnect === 'string' ? item.interconnect : ''
      const hardwareId = hardwareIdOf(`${gpuType} ${interconnect}`, { requireSxm: true })
      const cents = sourceText(item.hourly_price)
      const gpus = sourceText(item.num_gpus)
      if (hardwareId === null || !/^\d{1,9}$/.test(cents) || !/^[1-9]\d{0,2}$/.test(gpus)) continue
      const rate = Decimal.parse(cents).dividedBy(Decimal.parse(gpus)).dividedBy(HUNDRED)
      if (!rate.isPositive()) continue
      observations.push({
        aggregator: this.aggregator,
        provider: item.cloud,
        model: hardwareId,
        dimension: 'gpu_hour',
        rate: rate.toString(),
      })
    }
    if (observations.length === 0) throw aggregatorStructureChanged('Shadeform')
    return observations
  }
}
