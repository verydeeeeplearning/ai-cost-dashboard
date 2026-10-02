import type { ResultCostDto } from '@/application/dtos/result-document'
import { completedDocument } from '../calculations/calculation-context'
import { toCostValueDto, toRatioDto } from '@/application/mappers/domain-dto'
import { costOf } from '@/application/mappers/result-document'
import type {
  ComparisonAmountDto,
  ComparisonFingerprintDto,
} from '@/application/platform/dtos/comparisons'
import type { StoredRun } from '@/application/platform/ports/project-repositories'
import type { ResultSummary } from '@/application/platform/calculation/result-summary'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'
import { comparisonSemanticsOf } from '@/application/platform/calculation/comparison-basis'
import type {
  AmountDifference,
  RunAmounts,
  RunComparisonFacts,
  WorkloadAmount,
} from '@/domain/platform/comparisons/comparison'
import {
  calculatedCost,
  notApplicableCost,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'

/** 실행 기록의 가격 참조와 비교 기준이다. 3-1 이전 실행의 manifest에 공개 버전이 없으면 계산 버전을 사용한다. */
export function comparisonFactsOf(run: StoredRun): RunComparisonFacts {
  const manifest = (run.manifest ?? {}) as {
    readonly publicReleaseId?: string
    readonly contractReleaseId?: string | null
  }
  return {
    status: run.status,
    completeness: run.completeness,
    basis: run.comparisonBasis as ComparisonBasis | null,
    ...(run.resultDocument === null
      ? {}
      : { semantics: comparisonSemanticsOf(run.resultDocument.scenario) }),
    engineVersion: run.engineVersion,
    prices: {
      catalogReleaseId: run.catalogReleaseId,
      publicReleaseId: manifest.publicReleaseId ?? run.catalogReleaseId,
      contractReleaseId: manifest.contractReleaseId ?? null,
    },
  }
}

/** 실행의 가격·비가격·엔진 참조를 저장 시점의 값으로 고정한다. */
export function fingerprintOf(run: StoredRun): ComparisonFingerprintDto {
  const facts = comparisonFactsOf(run)
  return {
    runId: run.id,
    ...(facts.basis?.basisVersion === 2
      ? {
          basisVersion: 2 as const,
          selectionHash: facts.basis.selectionHash ?? null,
          priceHash: facts.basis.priceHash ?? null,
        }
      : {}),
    calculationKey: run.calculationKey,
    engineVersion: run.engineVersion,
    ...facts.prices,
    assumptionHash: facts.basis?.assumptionHash ?? null,
    demandHash: facts.basis?.demandHash ?? null,
    resultHash: run.resultHash,
  }
}

/**
 * 결과 문서의 계산 통화 금액을 도메인 비용 값으로 되돌린다. 표시 통화로 환산한 금액이면 원래 계산 통화 금액을 사용한다.
 * 미산정·적용 불가는 사유를 유지하고, 계산 통화 금액을 찾지 못하면 미산정으로 본다.
 */
export function costValueOf(cost: ResultCostDto, currency: string): CostValue {
  if (cost.status === 'not_applicable') return notApplicableCost(cost.reasonCode ?? 'MISSING_PRICE')
  const amount =
    cost.status !== 'calculated'
      ? null
      : cost.original?.currency === currency
        ? cost.original.amount
        : cost.currency === currency
          ? cost.amount
          : null
  return amount === null
    ? unknownCost(cost.reasonCode ?? 'MISSING_PRICE', cost.missingFields)
    : calculatedCost(Money.of(Decimal.parse(amount), currency))
}

/** 실행 요약의 기간·누적 금액이다. 기간 이름은 요약의 이름을 사용한다. */
export function runAmountsOf(run: StoredRun, currency: string): RunAmounts {
  const summary = run.resultSummary as ResultSummary
  return {
    periods: summary.periods.map((period) => ({
      periodId: period.periodId,
      label: period.label,
      amount: costValueOf(period.total, currency),
    })),
    cumulative: costValueOf(summary.cumulative, currency),
  }
}

/** 결과 문서의 업무별 선택 대안과 누적 금액이다. */
export function workloadAmountsOf(run: StoredRun, currency: string): WorkloadAmount[] {
  const document = completedDocument(run)
  return document.workloads.map((workload) => ({
    workloadId: workload.workloadId,
    optionId: workload.optionId,
    amount: costValueOf(workload.cumulative, currency),
  }))
}

export function amountDto(value: AmountDifference): ComparisonAmountDto {
  return {
    baseline: costOf(toCostValueDto(value.baseline)),
    target: costOf(toCostValueDto(value.target)),
    difference: costOf(toCostValueDto(value.difference)),
    changeRate: toRatioDto(value.changeRate),
  }
}
