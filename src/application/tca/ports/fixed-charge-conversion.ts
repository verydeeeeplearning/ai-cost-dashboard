import type { ChargeConversionPin } from '@/domain/tca/charge-units'
import type { ChargeConversionFact } from '@/domain/tca/unit-charge-line'
export interface FixedChargeConversion {
  readonly fact: ChargeConversionFact
  readonly pin: ChargeConversionPin
}
