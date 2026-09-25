import { sumCosts, type CostValue } from '@/domain/value-objects/cost-value'
import { costEvidenceInput, createEvidence, type Evidence } from '@/domain/value-objects/evidence'
import { FORMULA_IDS } from './formula-ids'

export interface PeriodCost {
  readonly periodId: string
  readonly cost: CostValue
}

export interface TcoPeriod {
  readonly periodId: string
  readonly annual: CostValue
  readonly cumulative: CostValue
  readonly evidence: Evidence
}

/**
 * 연간 지출을 누적해 TCO를 계산한다. TCO는 명목 현금 지출의 누적 합이며 할인율과 잔존가치를 반영하지 않는다.
 * 한 해라도 미산정이면 그 해 이후의 누적 TCO는 미산정이고, 확인된 부분합을 보존한다.
 */
export function accumulateTco(periods: readonly PeriodCost[]): readonly TcoPeriod[] {
  return Object.freeze(
    periods.map((period, index) => {
      const included = periods.slice(0, index + 1)
      const tcoPeriod: TcoPeriod = {
        periodId: period.periodId,
        annual: period.cost,
        cumulative: sumCosts(included.map((item) => item.cost)),
        evidence: createEvidence(
          FORMULA_IDS.cumulativeTco,
          included.map((item) => costEvidenceInput(`annual:${item.periodId}`, item.cost)),
        ),
      }
      return Object.freeze(tcoPeriod)
    }),
  )
}
