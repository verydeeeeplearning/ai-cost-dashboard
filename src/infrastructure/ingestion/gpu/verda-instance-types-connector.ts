import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { fetchModelList, requireFirstPage } from '../inference/model-list'
import { isRecord, sourceText } from '../source-rows'
import { decimalTextOf } from '../units/source-units'
import { GpuOffers, gpuRentalRow, hardwareIdOf, jsonEvidence } from './gpu-rows'

export const VERDA_INSTANCE_TYPES_URL = 'https://api.verda.com/v1/instance-types'
export const VERDA_PARSER_VERSION = 'verda-instance-types/1'

/**
 * Verda(구 DataCrunch) 인스턴스 유형 API의 온디맨드 시간당 가격을 읽는다(2D 7-3). 가격은 인스턴스 기준이므로 원문의
 * GPU 수를 구성 단위 조건으로 기록한다. 스팟·동적 가격은 요금 조건이 다르므로 읽지 않고, 통화가 USD가 아니면 발행을
 * 막는다.
 */
export class VerdaInstanceTypesConnector implements SourceConnector {
  readonly parserVersion = VERDA_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'Verda')
    const { response, models } = await fetchModelList(
      this.http,
      VERDA_INSTANCE_TYPES_URL,
      null,
      'Verda',
    )
    const offers = new GpuOffers()
    models.forEach((item: unknown, index) => {
      const location = `[${index}]`
      if (!isRecord(item) || !isRecord(item.gpu) || typeof item.instance_type !== 'string')
        return offers.skip(location, 'SOURCE_ROW_MALFORMED')
      const description = typeof item.gpu.description === 'string' ? item.gpu.description : ''
      const hardwareId = hardwareIdOf(description, { requireSxm: true })
      if (hardwareId === null) return offers.skip(location, 'HARDWARE_NOT_REGISTERED')
      const gpus = sourceText(item.gpu.number_of_gpus)
      const rate = decimalTextOf(sourceText(item.price_per_hour))
      if (!/^[1-9]\d{0,2}$/.test(gpus) || rate === null)
        return offers.skip(location, 'SOURCE_ROW_MALFORMED')
      offers.add({
        ...gpuRentalRow({
          provider: 'Verda',
          channel: 'verda',
          hardwareId,
          product: item.instance_type,
          rate,
          term: 'on_demand',
          gpusPerUnit: gpus,
          sourceRef: `${VERDA_INSTANCE_TYPES_URL}#${item.instance_type}`,
          location,
        }),
        ...(item.currency === 'usd'
          ? {}
          : {
              sourceIssues: [
                {
                  code: 'SOURCE_CURRENCY_UNEXPECTED',
                  severity: 'blocking' as const,
                  field: 'currency',
                },
              ],
            }),
      })
    })
    return offers.page(jsonEvidence(response), 'Verda')
  }
}
