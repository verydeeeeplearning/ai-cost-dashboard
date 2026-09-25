import type { CostValueDto } from '@/application/dtos/common'
import type { ComparabilityDto, MixCellDto } from '@/application/dtos/mix-view'
import type { OptionOverviewDto, WorkloadOverviewDto } from '@/application/dtos/scenario-overview'
import {
  COMPONENT_LABELS,
  COPY,
  DATA_REQUIREMENT_LABELS,
  PRICING_CONDITION_LABELS,
} from '@/presentation/copy'
import {
  costStatusLabel,
  formatDelta,
  formatMoneyFull,
  reasonText,
  tierLabel,
  violationText,
} from '@/presentation/view-models/format'
import { CostValueCell } from './cost-value-cell'
import styles from './mix-matrix.module.css'

interface MixMatrixProps {
  readonly workloads: readonly WorkloadOverviewDto[]
  readonly options: readonly OptionOverviewDto[]
  readonly cells: readonly MixCellDto[]
  readonly comparability: ComparabilityDto
  readonly onSelect: (workloadId: string, optionId: string) => void
  readonly onShowEvidence: (workloadId: string, optionId: string) => void
}

const TOP_TIER = 'flagship'

/**
 * 업무별 배포 방식 조합 표(시안 C)다. 업무마다 칸 하나를 선택하고, 조건을 충족하지 않는 칸은
 * 사유와 함께 비활성화한다. 칸 금액은 그 칸을 선택했을 때 업무에 배분되는 누적 금액이다.
 */
export function MixMatrix(props: MixMatrixProps) {
  const { workloads, options, cells } = props
  const missingByOption = missingComponentsByOption(props.comparability)
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <caption className={styles.caption}>{COPY.matrix.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{COPY.matrix.workloadHeader}</th>
            {options.map((option) => (
              <th scope="col" key={option.optionId}>
                <span className={styles.optionName}>{option.name}</span>
                {option.kind === 'gpu' ? (
                  <span className={styles.optionMeta}>{gpuPricingText(option)}</span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {workloads.map((workload) => (
            <tr key={workload.workloadId}>
              <th scope="row" className={styles.workload}>
                <span className={styles.workloadName}>{workload.name}</span>
                <span className={styles.chips}>
                  <span className={styles.chip}>{requirementLabel(workload)}</span>
                  <span className={styles.chip}>
                    {DATA_REQUIREMENT_LABELS[workload.dataRequirement] ?? workload.dataRequirement}
                  </span>
                </span>
              </th>
              {options.map((option) => {
                const cell = cells.find(
                  (item) =>
                    item.workloadId === workload.workloadId && item.optionId === option.optionId,
                )
                return (
                  <td key={option.optionId} className={styles.cellSlot}>
                    {cell === undefined ? null : (
                      <MatrixCell
                        cell={cell}
                        workload={workload}
                        option={option}
                        missingComponents={missingByOption.get(option.optionId) ?? []}
                        onSelect={props.onSelect}
                        onShowEvidence={props.onShowEvidence}
                      />
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface MatrixCellProps {
  readonly cell: MixCellDto
  readonly workload: WorkloadOverviewDto
  readonly option: OptionOverviewDto
  readonly missingComponents: readonly string[]
  readonly onSelect: MixMatrixProps['onSelect']
  readonly onShowEvidence: MixMatrixProps['onShowEvidence']
}

function MatrixCell({ cell, workload, option, missingComponents, ...handlers }: MatrixCellProps) {
  const label = COPY.matrix.cellLabel(workload.name, option.name)
  if (!cell.eligible || cell.cumulative === undefined) {
    const reasons = cell.violations.map(violationText)
    return (
      <button
        type="button"
        className={styles.cell}
        disabled
        aria-label={`${label}: ${COPY.matrix.blocked}, ${reasons.join(', ')}`}
      >
        <span className={styles.sub}>{COPY.matrix.blocked}</span>
        {reasons.map((reason) => (
          <span key={reason} className={styles.why}>
            {reason}
          </span>
        ))}
      </button>
    )
  }
  const delta = cell.deltaIfSelected
  const spoken = [costText(cell.cumulative), ...(cell.baseline ? [COPY.matrix.baseline] : [])]
  return (
    <div className={styles.cellGroup}>
      <button
        type="button"
        className={styles.cell}
        aria-pressed={cell.selected}
        aria-label={`${label}: ${spoken.join(', ')}`}
        onClick={() => handlers.onSelect(cell.workloadId, cell.optionId)}
      >
        <CostValueCell cost={cell.cumulative} />
        {option.kind === 'gpu' ? (
          <span className={styles.sub}>{COPY.matrix.sharedAllocation}</span>
        ) : (
          <span className={styles.model} title={option.model}>
            {option.model}
          </span>
        )}
        {cell.selected ? (
          <span className={styles.sub}>{COPY.matrix.selected}</span>
        ) : delta?.status === 'calculated' ? (
          <span className={styles.sub}>
            {COPY.matrix.deltaIfSelected(formatDelta(delta.value))}
          </span>
        ) : null}
        {cell.baseline ? <span className={styles.tag}>{COPY.matrix.baseline}</span> : null}
        {missingComponents.length === 0 ? null : (
          <span className={styles.warning}>
            <span aria-hidden="true">▲ </span>
            {COPY.matrix.missingComponents(
              missingComponents.map((item) => COMPONENT_LABELS[item] ?? item).join('·'),
            )}
          </span>
        )}
      </button>
      <button
        type="button"
        className={styles.evidence}
        aria-label={COPY.matrix.evidenceLabel(workload.name, option.name)}
        onClick={() => handlers.onShowEvidence(cell.workloadId, cell.optionId)}
      >
        {COPY.matrix.evidenceButton}
      </button>
    </div>
  )
}

/** 화면 낭독용 금액 문구다. 미산정과 적용 불가는 상태와 사유를 읽는다. */
function costText(cost: CostValueDto): string {
  return cost.status === 'calculated'
    ? formatMoneyFull(cost.value)
    : `${costStatusLabel(cost.status)}(${reasonText(cost)})`
}

/** GPU 대안에 적용한 단가 조건이다. 모든 GPU 임대 대안은 같은 단가 조건을 사용한다. */
function gpuPricingText(option: OptionOverviewDto): string {
  const condition = option.pricingCondition
  const pricing =
    condition === undefined || condition === 'purchase'
      ? COPY.matrix.purchase
      : (PRICING_CONDITION_LABELS[condition] ?? condition)
  return `${COPY.matrix.optionKind.gpu} · ${pricing}`
}

function requirementLabel(workload: WorkloadOverviewDto): string {
  const tier = workload.requiredTier
  if (tier === null) {
    return COPY.matrix.tierUnset
  }
  return tier === TOP_TIER ? tierLabel(tier) : COPY.matrix.tierAtLeast(tierLabel(tier))
}

function missingComponentsByOption(comparability: ComparabilityDto): Map<string, string[]> {
  const missing = new Map<string, string[]>()
  for (const issue of comparability.issues) {
    if (issue.optionId !== undefined && issue.missingComponents !== undefined) {
      missing.set(issue.optionId, [...issue.missingComponents])
    }
  }
  return missing
}
