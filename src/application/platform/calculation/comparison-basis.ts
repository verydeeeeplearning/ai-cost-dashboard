import type { ReportDto } from '@/application/dtos/report'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import {
  calculationHashAssumptions,
  type PreparedScenario,
} from '@/application/scenario/prepare-scenario'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'

/** 엔진 버전과 릴리스 ID를 빼고 정규화한 계산 가정의 해시와 비용 포함 범위다. */
export async function comparisonBasisOf(
  prepared: PreparedScenario,
  report: ReportDto,
  hasher: Hasher,
): Promise<ComparisonBasis> {
  const input = prepared.model.input
  const calculationInput = calculationHashAssumptions(input, prepared.conversion)
  const scenarioWithoutReleaseId = Object.fromEntries(
    Object.entries(calculationInput.scenario).filter(([key]) => key !== 'releaseId'),
  )
  const assumptionHash = await hasher.sha256Hex(
    canonicalJson({ scenario: scenarioWithoutReleaseId, extraInput: calculationInput.extraInput }),
  )
  const boundaries = new Map(
    report.overview.options.map((option) => [option.optionId, option.boundary]),
  )
  const costScope = Object.fromEntries(
    report.overview.workloads.map((workload) => [
      workload.workloadId,
      boundaries.get(input.selection[workload.workloadId] ?? '') ?? {},
    ]),
  )
  return {
    assumptionHash,
    calculationCurrency: report.currency.calculation,
    displayCurrency: report.currency.display,
    workloadSetId: input.workloadSetId,
    periods: report.overview.periods.map((period) => ({
      periodId: period.periodId,
      label: period.label,
      months: Number(period.months),
    })),
    workloadIds: report.overview.workloads.map((workload) => workload.workloadId),
    pricingCondition: input.pricingCondition,
    selection: input.selection,
    costScope,
  }
}
