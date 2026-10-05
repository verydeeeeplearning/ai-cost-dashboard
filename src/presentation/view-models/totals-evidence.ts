import type { CostValueDto, EvidenceDto } from '@/application/dtos/common'
import type { MixTotalsDto, MixViewDto, OptionPeriodDto } from '@/application/dtos/mix-view'
import { COPY } from '@/presentation/copy'

// 합계 금액의 근거 보기 내용이다. 유스케이스가 계산한 대안별 기간 금액과 근거를 그대로 모으고,
// 화면에서 금액을 다시 계산하지 않는다.

export type TotalsTarget = 'selected' | 'baseline' | 'difference'

export interface EvidenceSectionView {
  readonly heading: string
  readonly cost: CostValueDto
  readonly evidence: readonly EvidenceDto[]
}

export interface TotalsEvidenceView {
  readonly title: string
  /** 근거 보기 제목 아래에 표시하는 산식이다. */
  readonly note?: string
  readonly sections: readonly EvidenceSectionView[]
}

export interface TotalsLabels {
  readonly period: (periodId: string) => string
  readonly option: (optionId: string) => string
  /** 누적 기간 표기다. 예를 들어 '1년차~3년차 누적'이다. */
  readonly range: string
  /** 조합 금액의 주어다. 지정하지 않으면 '선택 조합'을 사용한다. */
  readonly subject?: string
}

/**
 * 합계 금액의 근거다. 조합 합계는 기간마다 선택한 대안의 금액과 그 근거(GPU 수, 토큰 비용, 비용 요소)를
 * 나열하고 마지막에 누적 산식을 둔다. 기준안 대비 차이는 두 조합의 누적 근거를 보여준다.
 */
export function totalsEvidence(
  view: MixViewDto,
  target: TotalsTarget,
  labels: TotalsLabels,
): TotalsEvidenceView {
  const copy = COPY.totalsEvidence
  if (target === 'difference') {
    return {
      title: copy.differenceTitle,
      note: copy.differenceNote(labels.subject),
      sections: [
        cumulativeSection(view.selected, copy.selectedCumulative(labels.range, labels.subject)),
        cumulativeSection(view.baseline, copy.baselineCumulative(labels.range)),
      ],
    }
  }
  const totals = target === 'selected' ? view.selected : view.baseline
  const cumulativeHeading =
    target === 'selected'
      ? copy.selectedCumulative(labels.range, labels.subject)
      : copy.baselineCumulative(labels.range)
  return {
    title: target === 'selected' ? copy.selectedTitle(labels.subject) : copy.baselineTitle,
    sections: totalsSections(totals, labels, cumulativeHeading),
  }
}

/**
 * 합계 하나의 근거 절이다. 기간마다 선택한 대안의 금액과 그 근거를 나열하고 마지막에 누적 산식을 둔다. 조합 화면의
 * 선택 조합 합계와 실험 화면의 합계가 함께 사용한다.
 */
export function totalsSections(
  totals: MixTotalsDto,
  labels: TotalsLabels,
  cumulativeHeading: string,
): EvidenceSectionView[] {
  return [
    ...totals.periods.flatMap((period) =>
      period.options.map((option) => ({
        heading: COPY.totalsEvidence.optionPeriod(
          labels.period(period.periodId),
          labels.option(option.optionId),
        ),
        cost: option.cost,
        evidence: optionEvidence(option),
      })),
    ),
    cumulativeSection(totals, cumulativeHeading),
  ]
}

/** 기간 하나의 선택 조합 금액 근거다. 그 기간에 선택한 대안마다 금액과 계산 근거를 나열한다. */
export function periodEvidence(
  view: MixViewDto,
  periodId: string,
  labels: TotalsLabels,
): TotalsEvidenceView {
  const period = view.selected.periods.find((item) => item.periodId === periodId)
  const label = labels.period(periodId)
  return {
    title: COPY.periodChart.evidenceTitle(label, labels.subject),
    sections: (period?.options ?? []).map((option) => ({
      heading: COPY.totalsEvidence.optionPeriod(label, labels.option(option.optionId)),
      cost: option.cost,
      evidence: optionEvidence(option),
    })),
  }
}

export interface CellLabels {
  readonly period: (periodId: string) => string
  readonly option: (optionId: string) => string
  readonly workload: (workloadId: string) => string
}

/**
 * 업무 하나와 대안 하나의 칸 금액 근거다. 기간마다 이 칸을 선택했을 때 업무에 배분한 금액과 계산 근거를 나열한다.
 * 조합 표의 칸과 보고서의 업무 행이 함께 사용한다.
 */
export function cellEvidence(
  view: MixViewDto,
  workloadId: string,
  optionId: string,
  labels: CellLabels,
): TotalsEvidenceView {
  const cell = view.cells.find(
    (item) => item.workloadId === workloadId && item.optionId === optionId,
  )
  return {
    title: COPY.mixPage.evidenceTitle(labels.workload(workloadId), labels.option(optionId)),
    sections: (cell?.periods ?? []).map((period) => ({
      heading: labels.period(period.periodId),
      cost: period.cost,
      evidence: period.evidence,
    })),
  }
}

/** 대안 하나의 기간 금액을 계산한 순서다. GPU 수, 업무별 토큰 비용, 비용 요소 순서다. */
function optionEvidence(option: OptionPeriodDto): EvidenceDto[] {
  return [
    ...(option.sizingEvidence === undefined ? [] : [option.sizingEvidence]),
    ...option.directCosts.map(({ evidence }) => evidence),
    ...option.components.map(({ evidence }) => evidence),
  ]
}

/** 누적 금액의 근거 절이다. 마지막 기간의 누적 산식을 근거로 둔다. */
export function cumulativeSection(totals: MixTotalsDto, heading: string): EvidenceSectionView {
  const last = totals.periods.at(-1)
  return {
    heading,
    cost: totals.cumulative,
    evidence: last === undefined ? [] : [last.cumulativeEvidence],
  }
}
