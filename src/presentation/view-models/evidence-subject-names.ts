import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'

export interface EvidenceSubjectNames {
  readonly periods: Readonly<Record<string, string>>
  readonly workloads: Readonly<Record<string, string>>
}
export function evidenceSubjectNames(
  overview: Pick<ScenarioOverviewDto, 'periods' | 'workloads'>,
): EvidenceSubjectNames {
  return {
    periods: Object.fromEntries(overview.periods.map((period) => [period.periodId, period.label])),
    workloads: Object.fromEntries(
      overview.workloads.map((workload) => [workload.workloadId, workload.name]),
    ),
  }
}
/** 모델 구성 실험이 만든 분담 업무도 원래 업무 이름으로 표시한다. */
export function evidenceSubjectName(names: EvidenceSubjectNames, subject: string): string {
  const direct = Object.hasOwn(names.periods, subject)
    ? names.periods[subject]
    : Object.hasOwn(names.workloads, subject)
      ? names.workloads[subject]
      : undefined
  if (direct !== undefined) return direct
  const origin = Object.entries(names.workloads).find(
    ([id]) =>
      subject.startsWith(`${id}-routed`) &&
      /^(-\d+)?$/.test(subject.slice(id.length + '-routed'.length)),
  )
  return origin ? `${origin[1]} · 분담 요청` : '대상'
}
