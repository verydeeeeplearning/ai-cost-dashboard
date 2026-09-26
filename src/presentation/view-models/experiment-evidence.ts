import type {
  CombinedExperimentDto,
  ExperimentsViewDto,
  ExperimentWorkloadPeriodDto,
} from '@/application/dtos/experiments-view'
import type { ExperimentKind } from '@/application/dtos/scenario-input'
import { COPY } from '@/presentation/copy'
import {
  cumulativeSection,
  totalsSections,
  type EvidenceSectionView,
  type TotalsEvidenceView,
  type TotalsLabels,
} from './totals-evidence'

// 비용 절감 실험 화면의 근거 보기 내용이다. 유스케이스가 계산한 금액과 근거를 그대로 모으고, 화면에서 금액을 다시
// 계산하지 않는다.

/**
 * 근거 보기 대상이다. 지표의 기준 시나리오, 모든 실험 적용, 결합 차이, 실험 간 중복 효과와, 효과 차트의 실험별 차이
 * 합계, 실험 하나의 결과, 업무 하나의 금액이다.
 */
export type ExperimentEvidenceTarget =
  | 'base'
  | 'combined'
  | 'difference'
  | 'overlap'
  | 'sum'
  | { readonly kind: ExperimentKind }
  | { readonly workloadId: string }

export interface ExperimentEvidenceLabels extends TotalsLabels {
  readonly workload: (workloadId: string) => string
}

/** 실험 간 중복 효과가 음수이면 결합 절감액이 실험별 절감액의 합보다 크므로 상승 효과로 표시한다. */
export function isSynergy(combined: CombinedExperimentDto | undefined): boolean {
  return (
    combined !== undefined &&
    combined.overlap.status === 'calculated' &&
    Number(combined.overlap.value.amount) < 0
  )
}

export function experimentEvidence(
  view: ExperimentsViewDto,
  target: ExperimentEvidenceTarget,
  labels: ExperimentEvidenceLabels,
): TotalsEvidenceView {
  const copy = COPY.experimentEvidence
  if (typeof target === 'object') {
    return 'workloadId' in target
      ? workloadView(view, target.workloadId, labels)
      : experimentView(view, target.kind, labels)
  }
  const { combined } = view
  const base = cumulativeSection(view.base, copy.baseCumulative(labels.range))
  const combinedCumulative =
    combined === undefined
      ? []
      : [cumulativeSection(combined, copy.combinedCumulative(labels.range))]
  const experimentCumulatives = view.experiments.flatMap(({ kind, outcome }) =>
    outcome === undefined
      ? []
      : [cumulativeSection(outcome, copy.experimentCumulative(nameOf(kind), labels.range))],
  )
  switch (target) {
    case 'base':
      return {
        title: copy.baseTitle,
        sections: totalsSections(view.base, labels, copy.baseCumulative(labels.range)),
      }
    case 'combined':
      return {
        title: copy.combinedTitle,
        sections:
          combined === undefined
            ? []
            : totalsSections(combined, labels, copy.combinedCumulative(labels.range)),
      }
    case 'difference':
      return {
        title: copy.differenceTitle,
        note: copy.differenceNote,
        sections: [...combinedCumulative, base],
      }
    case 'overlap':
      return {
        title: isSynergy(combined) ? copy.synergyTitle : copy.overlapTitle,
        note: copy.overlapNote,
        sections: [...combinedCumulative, ...experimentCumulatives, base],
      }
    case 'sum':
      return {
        title: copy.sumTitle,
        note: copy.sumNote,
        sections: [...experimentCumulatives, base],
      }
  }
}

function nameOf(kind: ExperimentKind): string {
  return COPY.experiments.names[kind] ?? kind
}

/** 실험 하나의 결과다. 실험을 적용한 합계의 근거를 먼저 두고 기준 시나리오의 누적 근거를 둔다. */
function experimentView(
  view: ExperimentsViewDto,
  kind: ExperimentKind,
  labels: ExperimentEvidenceLabels,
): TotalsEvidenceView {
  const copy = COPY.experimentEvidence
  const outcome = view.experiments.find((item) => item.kind === kind)?.outcome
  return {
    title: copy.experimentTitle(nameOf(kind)),
    note: copy.experimentNote,
    sections:
      outcome === undefined
        ? []
        : [
            ...totalsSections(
              outcome,
              labels,
              copy.experimentCumulative(nameOf(kind), labels.range),
            ),
            cumulativeSection(view.base, copy.baseCumulative(labels.range)),
          ],
  }
}

/** 업무 하나의 금액이다. 기준 시나리오, 계산한 실험, 결합 결과 순서로 기간별 금액과 근거를 나열한다. */
function workloadView(
  view: ExperimentsViewDto,
  workloadId: string,
  labels: ExperimentEvidenceLabels,
): TotalsEvidenceView {
  const copy = COPY.experimentEvidence
  const workload = view.workloads.find((item) => item.workloadId === workloadId)
  const sectionsOf = (
    scenario: string,
    periods: readonly ExperimentWorkloadPeriodDto[],
  ): EvidenceSectionView[] =>
    periods.map((period) => {
      const option = labels.option(period.optionId)
      return {
        heading: copy.workloadPeriod(
          scenario,
          labels.period(period.periodId),
          period.routed ? copy.routed(option) : option,
        ),
        cost: period.cost,
        evidence: period.evidence,
      }
    })
  return {
    title: copy.workloadTitle(labels.workload(workloadId)),
    note: copy.workloadNote,
    sections:
      workload === undefined
        ? []
        : [
            ...sectionsOf(copy.baseScenario, workload.basePeriods),
            ...workload.experiments.flatMap((item) => sectionsOf(nameOf(item.kind), item.periods)),
            ...(workload.combined === undefined
              ? []
              : sectionsOf(copy.combinedScenario, workload.combined.periods)),
          ],
  }
}
