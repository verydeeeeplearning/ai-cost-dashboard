import type { ReportDto } from '@/application/dtos/report'
import { canonicalJson, compareText } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import {
  calculationHashAssumptions,
  type PreparedScenario,
} from '@/application/scenario/prepare-scenario'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'
import type { ComparisonSemantics } from '@/domain/platform/calculations/calculation-run'
import { DECISION_ENGINE_VERSION } from '@/application/engine-version'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'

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
  const modern = prepared.record.engineVersion === DECISION_ENGINE_VERSION
  let assumptionHash: string, demandHash: string
  let selectionHash: string | undefined, priceHash: string | undefined
  if (modern) {
    const facts = comparisonSemanticsOf(input)
    ;[assumptionHash, demandHash, selectionHash, priceHash] = await Promise.all([
      hasher.sha256Hex(facts.assumption),
      hasher.sha256Hex(facts.demand),
      hasher.sha256Hex(facts.selection),
      hasher.sha256Hex(facts.price),
    ])
  } else
    [assumptionHash, demandHash] = await Promise.all([
      hasher.sha256Hex(canonicalJson({ scenario, extraInput: calculationInput.extraInput })),
      hasher.sha256Hex(
        canonicalJson({ scenario: demand, extraInput: calculationInput.extraInput }),
      ),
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
    ...(modern ? { basisVersion: 2 as const, selectionHash, priceHash } : {}),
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

/** 저장한 원본 입력에서 확인한 사실만 사용한다. 없는 과거 가격·성능을 보충하지 않는다. */
export function comparisonSemanticsOf(input: ScenarioInput): ComparisonSemantics {
  const normalized = normalizeStoredScenarioInput(input)
  const activeIds = new Set([
    ...Object.values(input.selection),
    ...Object.values(input.baselineSelection),
  ])
  const api = new Map(input.apiOptions?.map((row) => [row.id, row]))
  const selections = (chosen: ScenarioInput['selection']) =>
    Object.fromEntries(
      Object.entries(chosen).map(([workloadId, optionId]) => [
        workloadId,
        {
          optionId,
          modelId: api.get(optionId)?.modelId ?? null,
          sourceOptionId: api.get(optionId)?.sourceOptionId ?? optionId,
        },
      ]),
    )
  const hardware = (normalized.hardwareOptions ?? []).filter((row) => activeIds.has(row.optionId))
  return {
    demand: canonicalJson({
      workloadSetId: input.workloadSetId,
      periods: normalized.periods,
      workloads: normalized.workloads.map((row) => ({
        workloadId: row.workloadId,
        participationRates: row.participationRates ?? null,
        users: row.users ?? null,
        demand: row.demand ?? null,
      })),
    }),
    selection: canonicalJson({
      selection: selections(input.selection),
      baselineSelection: selections(input.baselineSelection),
      hardwareModels: hardware.map(({ optionId, modelKey, precision, hosting, hardwareId }) => ({
        optionId,
        modelKey,
        precision,
        hosting,
        hardwareId,
      })),
    }),
    price: canonicalJson({
      releaseId: input.releaseId,
      publicReleaseId: input.references?.publicReleaseId ?? input.releaseId,
      contractReleaseId: input.references?.contractReleaseId ?? null,
      vendorPriceSelections:
        normalized.references?.vendorPriceSelections
          ?.filter((row) => activeIds.has(row.optionId))
          .map((row) => ({
            sourceOptionId: api.get(row.optionId)?.sourceOptionId ?? row.optionId,
            priceRevisionId: row.priceRevisionId,
          }))
          .toSorted((left, right) => compareText(canonicalJson(left), canonicalJson(right))) ?? [],
      hardwarePrices: hardware.map(({ optionId, price }) => ({ optionId, price })),
    }),
    assumption: canonicalJson({
      pricingCondition: input.pricingCondition,
      workloads: normalized.workloads.map(
        ({ workloadId, requiredTier, dataRequirement, responseTarget }) => ({
          workloadId,
          requiredTier,
          dataRequirement,
          responseTarget: responseTarget ?? null,
        }),
      ),
      throughput: normalized.throughput,
      budget: normalized.budget,
      displayCurrency: normalized.displayCurrency ?? null,
      exchangeRate: normalized.exchangeRate ?? null,
      adoptedImprovements: normalized.adoptedImprovements ?? null,
      references:
        normalized.references === undefined
          ? null
          : omit(normalized.references, [
              'publicReleaseId',
              'contractReleaseId',
              'vendorPriceSelections',
            ]),
      hardware: hardware.map((row) =>
        omit(row, ['price', 'optionId', 'modelKey', 'precision', 'hosting', 'hardwareId']),
      ),
    }),
  }
}
