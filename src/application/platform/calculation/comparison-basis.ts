import type { ReportDto } from '@/application/dtos/report'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import {
  calculationHashAssumptions,
  type PreparedScenario,
} from '@/application/scenario/prepare-scenario'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'

/** 객체에서 지정한 키를 뺀 사본이다. */
function omit(value: object, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))
}

/**
 * 정규 계산 가정에서 가격 버전 ID(최상위 releaseId와 형식 5의 공개·계약 버전 ID)를 뺀다. 계약 정책, 평가일, 환율
 * 개정, 성능 선택은 비가격 가정이므로 남긴다.
 */
function withoutPriceReferences(scenario: object): Record<string, unknown> {
  const rest = omit(scenario, ['releaseId'])
  const references = rest.references
  if (references === undefined || references === null || typeof references !== 'object') return rest
  return { ...rest, references: omit(references, ['publicReleaseId', 'contractReleaseId']) }
}

/**
 * 비가격 fingerprint(assumptionHash), 수요 fingerprint(demandHash), 비용 포함 범위다. 비가격 fingerprint는 엔진
 * 버전과 가격 버전 ID를 뺀 정규 계산 가정의 해시이므로, 가격 버전만 바꾸면 같고 환율·성능·수요를 바꾸면 달라진다.
 * 수요 fingerprint는 비가격 fingerprint에서 선택 조합과 기준안을 더 뺀 해시다.
 */
export async function comparisonBasisOf(
  prepared: PreparedScenario,
  report: ReportDto,
  hasher: Hasher,
): Promise<ComparisonBasis> {
  const input = prepared.model.input
  const calculationInput = calculationHashAssumptions(input, prepared.conversion)
  const scenario = withoutPriceReferences(calculationInput.scenario)
  const demand = omit(scenario, ['selection', 'baselineSelection'])
  const [assumptionHash, demandHash] = await Promise.all([
    hasher.sha256Hex(canonicalJson({ scenario, extraInput: calculationInput.extraInput })),
    hasher.sha256Hex(canonicalJson({ scenario: demand, extraInput: calculationInput.extraInput })),
  ])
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
    demandHash,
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
