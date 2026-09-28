import type { SeatDeploymentOption } from '@/domain/entities/deployment-option'
import { requireNonNegative, requirePositive } from '@/domain/shared/input-guards'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  createEvidence,
  evidenceInput,
  type CostCalculation,
} from '@/domain/value-objects/evidence'
import { Money } from '@/domain/value-objects/money'
import { priceEvidenceInputs } from '@/domain/platform/catalog/price-evidence'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'

/** 좌석형 대안을 사용하는 주체의 사용자 수다. key는 업무 ID 같은 사용 주체의 ID다. */
export interface SeatUsage {
  readonly key: string
  readonly users: Decimal
}

export interface SeatCost {
  /** 구독하는 좌석 수다. */
  readonly seats: Decimal
  readonly calculation: CostCalculation
}

/**
 * 좌석형 구독 비용 = 좌석 수 × 좌석당 월 단가 × 개월 수다. 좌석 수는 사용자 수 합계를 올림한 값이다.
 * 같은 직원이 여러 업무를 사용할 수 있으므로 사용자 수 합계는 기간 직원 수를 넘지 않고, 사용자가 있으면 최소 좌석
 * 수 이상을 구독한다. 반면 사용자가 없으면 구독하지 않으므로 좌석 수와 비용은 0이다. 단가가 없으면 비용은 미산정이며
 * 0원으로 대체하지 않는다.
 */
export function calculateSeatCost(
  option: SeatDeploymentOption,
  usages: readonly SeatUsage[],
  employees: Decimal,
  months: Decimal,
): SeatCost {
  for (const usage of usages) {
    requireNonNegative(usage.users, 'users')
  }
  requireNonNegative(employees, 'employees')
  requirePositive(months, 'months')
  const { subscription, currency } = option
  const users = usages.reduce((sum, usage) => sum.plus(usage.users), Decimal.ZERO)
  const seats = seatCountOf(users, employees, subscription.minimumSeats)
  const result: SeatCost = {
    seats,
    calculation: Object.freeze({
      cost: seatLineCost(
        seats,
        subscription.pricePerSeatPerMonth,
        months,
        currency,
        subscription.priceResolution?.status === 'incomplete'
          ? subscription.priceResolution.code
          : undefined,
      ),
      evidence: createEvidence(
        FORMULA_IDS.seatSubscription,
        [
          evidenceInput('users', users, 'persons'),
          evidenceInput('employees', employees, 'persons'),
          evidenceInput(
            'minimumSeats',
            subscription.minimumSeats ?? null,
            'seats',
            subscription.sourceRef,
          ),
          evidenceInput('seats', seats, 'seats'),
          evidenceInput(
            'pricePerSeat',
            subscription.pricePerSeatPerMonth ?? null,
            `${currency}/seat-month`,
            subscription.sourceRef,
          ),
          evidenceInput('months', months, 'months'),
          ...(subscription.priceResolution?.status === 'resolved'
            ? priceEvidenceInputs(subscription.priceResolution, option.priceSelection?.query ?? {})
            : []),
          ...(subscription.priceResolution?.status === 'incomplete'
            ? [evidenceInput('priceResolution', subscription.priceResolution.code)]
            : []),
        ],
        [{ code: ASSUMPTION_CODES.seatBilling, value: subscription.billing }],
      ),
    }),
  }
  return Object.freeze(result)
}

function seatCountOf(
  users: Decimal,
  employees: Decimal,
  minimumSeats: Decimal | undefined,
): Decimal {
  const capped = users.compare(employees) > 0 ? employees : users
  if (capped.isZero()) {
    return Decimal.ZERO
  }
  const seats = capped.ceil()
  return minimumSeats !== undefined && seats.compare(minimumSeats) < 0 ? minimumSeats : seats
}

function seatLineCost(
  seats: Decimal,
  pricePerSeatPerMonth: Decimal | undefined,
  months: Decimal,
  currency: string,
  reasonCode: string = REASON_CODES.missingPrice,
): CostValue {
  if (seats.isZero()) {
    return calculatedCost(Money.zero(currency))
  }
  if (pricePerSeatPerMonth === undefined) {
    return unknownCost(reasonCode, ['pricePerSeat'])
  }
  return calculatedCost(Money.of(seats.times(pricePerSeatPerMonth).times(months), currency))
}
