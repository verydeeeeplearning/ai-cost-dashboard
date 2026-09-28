import { PlatformDomainError } from '@/domain/platform/platform-error'
import { Decimal } from '@/domain/value-objects/decimal'
import type { CalculationRun } from '@/domain/platform/calculations/calculation-run'
import { assertApprovableRun } from './approval'

export interface BaselineSnapshot {
  readonly calculationCurrency: string
  readonly periods: readonly {
    readonly periodId: string
    readonly label: string
    readonly amount: string
  }[]
  readonly cumulative: string
  readonly display: {
    readonly currency: string
    readonly exchangeRate: string | null
    readonly exchangeRateAsOf: string | null
    readonly userInput: boolean
    readonly periods: readonly { readonly periodId: string; readonly amount: string }[]
    readonly cumulative: string
  }
  readonly calculationKey: string
  readonly engineVersion: string
  readonly catalogReleaseId: string
  readonly resultHash: string
}
export interface SnapshotInput extends Pick<CalculationRun, 'status' | 'completeness'> {
  readonly calculationCurrency: string
  readonly periods: readonly {
    readonly periodId: string
    readonly label: string
    readonly amount: string | null
  }[]
  readonly cumulative: string | null
  readonly display: Omit<BaselineSnapshot['display'], 'periods' | 'cumulative'> & {
    readonly periods: readonly { readonly periodId: string; readonly amount: string | null }[]
    readonly cumulative: string | null
  }
  readonly calculationKey: string | null
  readonly engineVersion: string
  readonly catalogReleaseId: string
  readonly resultHash: string | null
}

function amount(value: string | null): string {
  if (value === null)
    throw new PlatformDomainError('RUN_INCOMPLETE', '미산정 금액으로는 승인 금액을 고정할 수 없다.')
  Decimal.parse(value)
  return value
}

/** 실행에서 받은 두 통화의 금액을 복사한다. 기준정보를 다시 읽거나 표시 환율로 다시 계산하지 않는다. */
export function createBaselineSnapshot(input: SnapshotInput): BaselineSnapshot {
  assertApprovableRun(input)
  if (input.calculationKey === null || input.resultHash === null)
    throw new PlatformDomainError('RUN_FAILED', '계산 기록을 식별할 수 없다.')
  if (
    input.periods.length === 0 ||
    input.periods.length !== input.display.periods.length ||
    input.periods.some(
      (period, index) => period.periodId !== input.display.periods[index]?.periodId,
    ) ||
    (input.calculationCurrency !== input.display.currency && input.display.exchangeRate === null)
  )
    throw new PlatformDomainError('RUN_INCOMPLETE', '승인 금액의 기간 구성과 환율을 확인한다.')
  return Object.freeze({
    calculationCurrency: input.calculationCurrency,
    periods: Object.freeze(
      input.periods.map((period) => Object.freeze({ ...period, amount: amount(period.amount) })),
    ),
    cumulative: amount(input.cumulative),
    display: Object.freeze({
      ...input.display,
      periods: Object.freeze(
        input.display.periods.map((period) =>
          Object.freeze({ ...period, amount: amount(period.amount) }),
        ),
      ),
      cumulative: amount(input.display.cumulative),
    }),
    calculationKey: input.calculationKey,
    engineVersion: input.engineVersion,
    catalogReleaseId: input.catalogReleaseId,
    resultHash: input.resultHash,
  })
}
