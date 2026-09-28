import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'
import { useId } from 'react'
import { COPY } from '@/presentation/copy'
import { CostValueCell } from './cost-value-cell'
import { EvidenceButton } from './evidence-button'
import styles from './experiment-workload-table.module.css'
import { toneOf } from './kpi-strip'
import { ScrollRegion } from './scroll-region'

interface ExperimentWorkloadTableProps {
  readonly view: ExperimentsViewDto
  readonly workloadName: (workloadId: string) => string
  /** 지정하면 업무 이름 옆에 그 업무 금액의 근거 보기 버튼을 둔다. */
  readonly onShowEvidence?: ((workloadId: string) => void) | undefined
}

/**
 * 업무별 실험 효과 표다. 업무마다 기준 시나리오의 누적 금액, 계산한 실험별 차이, 모든 실험을 함께 적용한 누적 금액과
 * 차이를 한 행에 표시한다. 열 제목은 2단이며, 위 행은 실험별 차이와 모든 실험 적용 묶음이고 아래 행은 실험 이름과
 * 결합 결과 항목이다. 모델 구성 실험으로 나눈 요청의 금액은 유스케이스가 원래 업무에 합산한다.
 */
export function ExperimentWorkloadTable({
  view,
  workloadName,
  onShowEvidence,
}: ExperimentWorkloadTableProps) {
  const labelId = useId()
  const copy = COPY.experiments.workloadTable
  const kinds = view.experiments.flatMap(({ kind, outcome }) =>
    outcome === undefined ? [] : [kind],
  )
  const hasCombined = view.combined !== undefined
  const grouped = kinds.length > 0 || hasCombined
  const rowSpan = grouped ? 2 : undefined
  return (
    <div className={styles.wrap}>
      {/* 좁은 화면에서는 표만 가로로 스크롤하고, 설명 문장은 화면 폭 안에서 줄을 바꾼다. */}
      <ScrollRegion label={COPY.scrollRegion.table(copy.title)} className={styles.scroll}>
        <table className={styles.table} data-compact={!grouped}>
          <caption className={styles.caption}>{copy.title}</caption>
          <thead>
            <tr>
              <th scope="col" rowSpan={rowSpan}>
                {copy.workloadColumn}
              </th>
              <th scope="col" rowSpan={rowSpan}>
                {copy.baseColumn}
              </th>
              {kinds.length === 0 ? null : (
                <th scope="colgroup" colSpan={kinds.length} className={styles.group}>
                  {copy.experimentsGroup}
                </th>
              )}
              {hasCombined ? (
                <th scope="colgroup" colSpan={2} className={styles.group}>
                  {copy.combinedGroup}
                </th>
              ) : null}
            </tr>
            {grouped ? (
              <tr>
                {kinds.map((kind) => (
                  <th key={kind} scope="col">
                    {COPY.experiments.names[kind] ?? kind}
                  </th>
                ))}
                {hasCombined ? (
                  <>
                    <th scope="col">{copy.cumulativeColumn}</th>
                    <th scope="col">{copy.differenceColumn}</th>
                  </>
                ) : null}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {view.workloads.map((workload) => (
              <tr key={workload.workloadId}>
                <th scope="row" aria-labelledby={`${labelId}-${workload.workloadId}`}>
                  <span className={styles.rowHead}>
                    <span id={`${labelId}-${workload.workloadId}`}>
                      {workloadName(workload.workloadId)}
                    </span>
                    {onShowEvidence === undefined ? null : (
                      <EvidenceButton
                        label={COPY.experimentEvidence.workloadButton(
                          workloadName(workload.workloadId),
                        )}
                        onClick={() => onShowEvidence(workload.workloadId)}
                      />
                    )}
                  </span>
                </th>
                <td>
                  <CostValueCell cost={workload.base} compact />
                </td>
                {kinds.map((kind) => {
                  const cost = workload.experiments.find((item) => item.kind === kind)
                  return (
                    <td
                      key={kind}
                      data-tone={cost === undefined ? 'neutral' : toneOf(cost.difference)}
                    >
                      {cost === undefined ? null : (
                        <CostValueCell cost={cost.difference} compact signed />
                      )}
                    </td>
                  )
                })}
                {workload.combined === undefined ? null : (
                  <>
                    <td>
                      <CostValueCell cost={workload.combined.cumulative} compact />
                    </td>
                    <td data-tone={toneOf(workload.combined.difference)}>
                      <CostValueCell cost={workload.combined.difference} compact signed />
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className={styles.note}>{copy.note}</p>
    </div>
  )
}
