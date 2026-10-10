import type { PublicEconomicCalculationInput } from '../ports/public-economic-references'
import type { TokenPricing } from '@/domain/entities/deployment-option'
import { Decimal } from '@/domain/value-objects/decimal'
import { PlatformError } from '@/application/platform/platform-errors'

type ApiSnapshot = Extract<PublicEconomicCalculationInput, { kind: 'api_price' }>
/** 순수 변환입니다. 호출자는 고정 출처의 현재 권리·적용범위를 검사한 뒤 명시적 가정을 전달합니다. */
export function observedApiTokenPricing(
  input: ApiSnapshot,
  output: ApiSnapshot,
  policy: 'observed_snapshot/1',
): TokenPricing {
  if (
    policy !== 'observed_snapshot/1' ||
    input.assumption.policy !== policy ||
    output.assumption.policy !== policy ||
    input.fixed.revisionId !== output.fixed.revisionId ||
    input.fixed.normalizedHash !== output.fixed.normalizedHash ||
    input.price.dimension !== 'input_token' ||
    output.price.dimension !== 'output_token' ||
    input.price.modelId !== output.price.modelId ||
    input.price.provider !== output.price.provider ||
    input.price.channel !== output.price.channel ||
    input.price.currency !== output.price.currency ||
    input.price.unitQuantity !== '1000000' ||
    output.price.unitQuantity !== '1000000' ||
    input.price.effectiveDateStatus !== 'unknown' ||
    output.price.effectiveDateStatus !== 'unknown'
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    inputPerMillion: Decimal.parse(input.price.rate),
    outputPerMillion: Decimal.parse(output.price.rate),
    sourceRef: `${input.price.id}|${output.price.id}|${policy}`,
  }
}
