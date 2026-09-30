import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { fetchModelList, requireFirstPage } from '../inference/model-list'
import { isRecord, sourceText } from '../source-rows'
import { decimalTextOf } from '../units/source-units'
import { GpuOffers, NOT_ORDERABLE, gpuRentalRow, jsonEvidence } from './gpu-rows'

export const VULTR_METAL_PLANS_URL = 'https://api.vultr.com/v2/plans-metal'
export const VULTR_PARSER_VERSION = 'vultr-plans-metal/1'

/** Vultr GPU 유형과 등록 하드웨어의 대응이다. 'NVIDIA_A100'(4개 구성)은 SXM 여부를 알 수 없으므로 대응하지 않는다. */
const VULTR_GPUS: Readonly<Record<string, string>> = {
  NVIDIA_H100: 'h100',
  NVIDIA_B200: 'b200',
  NVIDIA_A100_SXM: 'a100',
  AMD_MI300X: 'mi300x',
  AMD_MI325X: 'mi325x',
  AMD_MI355X: 'mi355x',
}

/**
 * Vultr 베어메탈 플랜 API의 GPU 서버 시간당 가격을 읽는다(2D 7-3). 가격은 서버 1대 기준이므로 GPU 수를 구성 단위
 * 조건으로 기록한다. 주문 가능한 리전이 없거나 온디맨드 주문을 받지 않는 플랜은 가격을 기록하되 주문 불가 경고를
 * 남긴다. 선점형 가격은 요금 조건이 다르므로 읽지 않는다.
 */
export class VultrMetalPlansConnector implements SourceConnector {
  readonly parserVersion = VULTR_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'Vultr')
    const { response, models } = await fetchModelList(
      this.http,
      VULTR_METAL_PLANS_URL,
      'plans_metal',
      'Vultr',
    )
    const offers = new GpuOffers()
    models.forEach((plan: unknown, index) => {
      const location = `plans_metal[${index}]`
      if (!isRecord(plan) || plan.gpu_brand === 'none' || plan.gpu_brand === undefined) return
      const hardwareId = typeof plan.gpu_type === 'string' ? VULTR_GPUS[plan.gpu_type] : undefined
      if (hardwareId === undefined) return offers.skip(location, 'HARDWARE_NOT_REGISTERED')
      const gpus = sourceText(plan.gpu_count)
      const rate = decimalTextOf(sourceText(plan.hourly_cost))
      if (typeof plan.id !== 'string' || !/^[1-9]\d{0,2}$/.test(gpus) || rate === null)
        return offers.skip(location, 'SOURCE_ROW_MALFORMED')
      const orderable =
        plan.deploy_ondemand === true && Array.isArray(plan.locations) && plan.locations.length > 0
      offers.add(
        gpuRentalRow({
          provider: 'Vultr',
          channel: 'vultr_metal',
          hardwareId,
          product: plan.id,
          rate,
          term: 'on_demand',
          gpusPerUnit: gpus,
          sourceRef: `${VULTR_METAL_PLANS_URL}#${plan.id}`,
          location,
          issues: orderable ? [] : [NOT_ORDERABLE],
        }),
      )
    })
    return offers.page(jsonEvidence(response), 'Vultr')
  }
}
