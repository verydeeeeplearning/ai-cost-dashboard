'use client'

import { Fragment, useId, useState, type FocusEvent } from 'react'
import type { CostValueDto } from '@/application/dtos/common'
import type { ComparabilityDto, MixCellDto } from '@/application/dtos/mix-view'
import type { OptionOverviewDto, WorkloadOverviewDto } from '@/application/dtos/scenario-overview'
import {
  COMPONENT_LABELS,
  COPY,
  DATA_REQUIREMENT_LABELS,
  PRICING_CONDITION_LABELS,
  SEAT_BILLING_LABELS,
} from '@/presentation/copy'
import {
  costStatusLabel,
  formatDelta,
  formatMoneyFull,
  reasonText,
  requiredTierText,
  unconfirmedText,
  violationText,
} from '@/presentation/view-models/format'
import { matrixColumns, modelSummary } from '@/presentation/view-models/mix-matrix'
import { CostValueCell } from './cost-value-cell'
import { EvidenceButton } from './evidence-button'
import styles from './mix-matrix.module.css'
import { StatusIcon } from './status-icon'

interface MixMatrixProps {
  readonly workloads: readonly WorkloadOverviewDto[]
  readonly options: readonly OptionOverviewDto[]
  readonly cells: readonly MixCellDto[]
  readonly comparability: ComparabilityDto
  readonly onSelect: (workloadId: string, optionId: string) => void
  readonly onShowEvidence: (workloadId: string, optionId: string) => void
  readonly onShowConditions: (optionId: string) => void
}

/**
 * 업무 열의 너비와 대안 열의 최소 너비다. 대안 열이 좁아져 금액이 줄바꿈되지 않도록 표의 최소 너비를 정하고,
 * 좁은 화면에서는 표를 가로로 스크롤한다.
 */
const WORKLOAD_COLUMN_WIDTH = 136
const MIN_OPTION_COLUMN_WIDTH = 118
/** 칸 사이 간격(px)이다. mix-matrix.module.css의 border-spacing과 같은 값이다. */
const CELL_SPACING = 5
/** 고정한 업무 열과 양쪽 간격이 가리는 가로 스크롤 영역의 왼쪽 폭이다. */
const STICKY_SCROLL_PADDING = WORKLOAD_COLUMN_WIDTH + 2 * CELL_SPACING

/**
 * 가로 스크롤 영역 안에서 키보드 초점을 받은 요소가 고정한 업무 열에 가려지거나 오른쪽 끝을 벗어나면 보이도록
 * 스크롤한다. 브라우저는 스크롤 영역 안에 일부라도 보이는 요소에 초점을 줄 때 스크롤하지 않으므로, 업무 열 아래에
 * 일부가 들어간 칸을 직접 드러낸다. 마우스로 누른 칸은 이미 보이는 칸이므로 표를 스크롤하지 않는다.
 */
function revealFocused(event: FocusEvent<HTMLDivElement>) {
  const wrap = event.currentTarget
  const target = event.target
  if (
    target === wrap ||
    !target.matches(':focus-visible') ||
    target.closest('tr > th:first-child') !== null
  ) {
    return
  }
  const area = wrap.getBoundingClientRect()
  const box = target.getBoundingClientRect()
  const hiddenLeft = area.left + STICKY_SCROLL_PADDING - box.left
  if (hiddenLeft > 0) {
    wrap.scrollLeft -= hiddenLeft
    return
  }
  const hiddenRight = box.right - (area.left + wrap.clientWidth)
  if (hiddenRight > 0) {
    wrap.scrollLeft += hiddenRight
  }
}

/**
 * 업무별 배포 방식 조합 표(시안 C)다. 업무마다 칸 하나를 선택하고, 조건을 충족하지 않는 칸은 사유와 함께
 * 비활성화한다. 칸 금액은 그 칸을 선택했을 때 업무에 배분되는 누적 금액이다. 기본으로 우위 대안만 표시하고,
 * 우위를 잃은 칸은 금액 대신 더 나은 대안을 알린다.
 */
export function MixMatrix(props: MixMatrixProps) {
  const { workloads, options, cells } = props
  const toggleId = useId()
  const [dominantOnly, setDominantOnly] = useState(true)
  const columns = matrixColumns(options, cells, dominantOnly)
  const missingByOption = missingComponentsByOption(props.comparability)
  const nameOf = (optionId: string) =>
    options.find((option) => option.optionId === optionId)?.name ?? optionId
  const lowest = rowLowestAmounts(
    cells.filter(
      (cell) =>
        (!dominantOnly || cell.shownWhenDominantOnly) &&
        columns.visible.some((option) => option.optionId === cell.optionId),
    ),
  )
  return (
    <div className={styles.matrix}>
      <div className={styles.toolbar}>
        <label htmlFor={toggleId} className={styles.toggle}>
          <input
            id={toggleId}
            type="checkbox"
            checked={dominantOnly}
            aria-describedby={`${toggleId}-hint`}
            onChange={(event) => setDominantOnly(event.target.checked)}
          />
          {COPY.matrix.dominantOnly}
        </label>
        <p id={`${toggleId}-hint`} className={styles.hint}>
          {COPY.matrix.dominantHint}
        </p>
        {columns.hiddenDominated.length === 0 && columns.hiddenBlocked.length === 0 ? null : (
          <p className={styles.hidden} role="status">
            <HiddenOptions options={columns.hiddenDominated} text={COPY.matrix.hiddenDominated} />
            <HiddenOptions options={columns.hiddenBlocked} text={COPY.matrix.hiddenBlocked} />
          </p>
        )}
      </div>
      <p className={styles.guide}>{COPY.matrix.selectGuide}</p>
      <p className={styles.hint}>{COPY.matrix.allocationDescription}</p>
      <div
        className={styles.wrap}
        style={{ scrollPaddingLeft: STICKY_SCROLL_PADDING }}
        onFocus={revealFocused}
      >
        <table
          className={styles.table}
          style={{
            minWidth: WORKLOAD_COLUMN_WIDTH + columns.visible.length * MIN_OPTION_COLUMN_WIDTH,
          }}
        >
          <caption className={styles.srOnly}>{COPY.matrix.caption}</caption>
          <colgroup>
            <col style={{ width: WORKLOAD_COLUMN_WIDTH }} />
            {columns.visible.map((option) => (
              <col key={option.optionId} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{COPY.matrix.workloadHeader}</th>
              {columns.visible.map((option) => (
                <th scope="col" key={option.optionId} className={styles.optionHeader}>
                  <span className={styles.optionName} data-option-name>
                    {option.name}
                  </span>
                  <span className={styles.optionMeta}>
                    {optionMetaParts(option).map((part, index) => (
                      <Fragment key={part}>
                        {index === 0 ? null : ' · '}
                        <span className={styles.metaPart} data-meta-part>
                          {part}
                        </span>
                      </Fragment>
                    ))}
                  </span>
                  <button
                    type="button"
                    className={styles.conditions}
                    aria-label={COPY.matrix.conditionsLabel(option.name)}
                    onClick={() => props.onShowConditions(option.optionId)}
                  >
                    {COPY.matrix.conditions}
                  </button>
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
                      {DATA_REQUIREMENT_LABELS[workload.dataRequirement] ??
                        workload.dataRequirement}
                    </span>
                    {workload.usageMode.value === 'automated' ? (
                      <span className={styles.chip} title={workload.usageMode.note}>
                        {COPY.matrix.automated}
                      </span>
                    ) : null}
                  </span>
                </th>
                {columns.visible.map((option) => {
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
                          dominantOnly={dominantOnly}
                          rowLowest={
                            (!dominantOnly || cell.shownWhenDominantOnly) &&
                            isRowLowest(cell, lowest)
                          }
                          betterOption={
                            cell.dominatedBy === undefined ? undefined : nameOf(cell.dominatedBy)
                          }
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
    </div>
  )
}

/**
 * 선택할 수 있는 칸의 상태 표지다. 화면은 이 표지로 선택 테두리와 미산정 빗금을 구분하고, 같은 뜻을 칸의 문구로도
 * 표시한다. 선택한 칸의 표지는 금액 상태보다 우선한다.
 */
function cellState(selected: boolean, status: string): 'selected' | 'unpriced' | 'available' {
  if (selected) return 'selected'
  return status === 'calculated' ? 'available' : 'unpriced'
}

interface MatrixCellProps {
  readonly cell: MixCellDto
  readonly workload: WorkloadOverviewDto
  readonly option: OptionOverviewDto
  readonly dominantOnly: boolean
  /** 업무의 누적 금액이 가장 낮은 칸이면, true다. */
  readonly rowLowest: boolean
  /** 이 칸보다 우위인 대안의 이름이다. */
  readonly betterOption: string | undefined
  readonly missingComponents: readonly string[]
  readonly onSelect: MixMatrixProps['onSelect']
  readonly onShowEvidence: MixMatrixProps['onShowEvidence']
}

function MatrixCell({
  cell,
  workload,
  option,
  dominantOnly,
  rowLowest,
  betterOption,
  missingComponents,
  ...handlers
}: MatrixCellProps) {
  const allocationId = useId()
  const label = COPY.matrix.cellLabel(workload.name, option.name)
  if (!cell.eligible || cell.cumulative === undefined) {
    const reasons = cell.violations.map(violationText).join(', ')
    return (
      <button
        type="button"
        className={styles.cell}
        data-state="blocked"
        disabled
        aria-label={`${label}: ${COPY.matrix.blocked}, ${reasons}`}
      >
        <span className={styles.why}>{reasons}</span>
      </button>
    )
  }
  if (dominantOnly && !cell.shownWhenDominantOnly) {
    return (
      <div className={styles.dominated} data-state="dominated">
        <span className={styles.dominatedTitle}>{COPY.matrix.notDominant}</span>
        {betterOption === undefined ? null : (
          <span className={styles.sub}>{COPY.matrix.betterOption(betterOption)}</span>
        )}
      </div>
    )
  }
  const delta = cell.deltaIfSelected
  const warnings = cell.unconfirmed.map(unconfirmedText)
  const spoken = [
    costText(cell.cumulative),
    ...warnings,
    ...(cell.baseline ? [COPY.matrix.baseline] : []),
    ...(rowLowest ? [COPY.matrix.rowLowest] : []),
  ]
  const allocationHint = allocationHintOf(option)
  const showAllocation = allocationHint !== undefined && cell.cumulative.status === 'calculated'
  if (showAllocation) spoken.push(COPY.matrix.sharedAllocation)
  const model = modelSummary(option.model)
  return (
    <div className={styles.cellGroup}>
      <button
        type="button"
        className={styles.cell}
        aria-pressed={cell.selected}
        aria-label={`${label}: ${spoken.join(', ')}`}
        data-state={cellState(cell.selected, cell.cumulative.status)}
        aria-describedby={showAllocation ? allocationId : undefined}
        data-row-lowest={rowLowest || undefined}
        onClick={() => handlers.onSelect(cell.workloadId, cell.optionId)}
      >
        <span className={styles.amount} data-cell-amount>
          <CostValueCell cost={cell.cumulative} />
        </span>
        {missingComponents.length === 0 ? null : (
          <span className={styles.warning}>
            <StatusIcon kind="warn" />
            {COPY.matrix.missingComponents(
              missingComponents.map((item) => COMPONENT_LABELS[item] ?? item).join('·'),
            )}
          </span>
        )}
        {warnings.map((text) => (
          <span key={text} className={styles.warning}>
            <StatusIcon kind="warn" />
            {text}
          </span>
        ))}
        <span className={styles.status}>
          {cell.selected ? <span className={styles.selected}>{COPY.matrix.selected}</span> : null}
          {rowLowest ? <span className={styles.lowest}>{COPY.matrix.rowLowest}</span> : null}
          {cell.baseline ? <span className={styles.tag}>{COPY.matrix.baseline}</span> : null}
          {showAllocation ? (
            <span className={styles.allocation}>{COPY.matrix.sharedAllocation}</span>
          ) : null}
        </span>
        {/* 모델, 더 나은 대안, 선택 시 차액은 칸에 마우스를 올리거나, 초점을 주거나, 선택했을 때 표시한다(UX-20). */}
        <span className={styles.detail} data-cell-detail>
          <span className={styles.model} title={model.full} data-model-line>
            {model.text}
          </span>
          {betterOption === undefined ? null : (
            <span className={styles.better}>{COPY.matrix.betterOption(betterOption)}</span>
          )}
          {!cell.selected && delta?.status === 'calculated' ? (
            <span>{COPY.matrix.deltaIfSelected(formatDelta(delta.value))}</span>
          ) : null}
        </span>
      </button>
      {showAllocation ? (
        <span id={allocationId} className={styles.srOnly}>
          {allocationHint}
        </span>
      ) : null}
      <EvidenceButton
        label={COPY.matrix.evidenceLabel(workload.name, option.name)}
        onClick={() => handlers.onShowEvidence(cell.workloadId, cell.optionId)}
        className={styles.evidenceSlot}
      />
    </div>
  )
}

/** 업무별로 금액을 표시하는 선택 가능 칸 가운데 누적 금액이 가장 낮은 금액이다. */
function rowLowestAmounts(cells: readonly MixCellDto[]): ReadonlyMap<string, number> {
  const lowest = new Map<string, number>()
  for (const cell of cells) {
    if (!cell.eligible || cell.cumulative?.status !== 'calculated') continue
    const amount = Number(cell.cumulative.value.amount)
    const current = lowest.get(cell.workloadId)
    if (current === undefined || amount < current) {
      lowest.set(cell.workloadId, amount)
    }
  }
  return lowest
}

function isRowLowest(cell: MixCellDto, lowest: ReadonlyMap<string, number>): boolean {
  return (
    cell.eligible &&
    cell.cumulative?.status === 'calculated' &&
    Number(cell.cumulative.value.amount) === lowest.get(cell.workloadId)
  )
}

/** 숨긴 대안의 개수와 이름이다. 숨긴 대안이 없으면 표시하지 않는다. */
function HiddenOptions({
  options,
  text,
}: {
  readonly options: readonly OptionOverviewDto[]
  readonly text: (count: number) => string
}) {
  return options.length === 0 ? null : (
    <span className={styles.hiddenGroup}>
      <span>{text(options.length)}</span>
      <span className={styles.hiddenNames}>
        {COPY.matrix.hiddenNames(options.map((option) => option.name).join(', '))}
      </span>
    </span>
  )
}

/** 화면 낭독용 금액 문구다. 미산정과 적용 불가는 상태와 사유를 읽는다. */
function costText(cost: CostValueDto): string {
  return cost.status === 'calculated'
    ? formatMoneyFull(cost.value)
    : `${costStatusLabel(cost.status)}(${reasonText(cost)})`
}

/**
 * 셀 금액 전체가 대안 비용의 업무별 배분액인 GPU 대안과 좌석형 대안의 배분값 설명이다. 반면 API 대안의 셀 금액은
 * 업무별로 직접 산정한 토큰 비용과, 고정비가 있으면, 고정비의 업무별 배분액을 더한 값이다. API 대안의 셀에는
 * 배분값을 표시하지 않고, 고정비의 배분 기준, 배분 전 총액, 업무별 토큰은 금액 근거에서 확인한다. 또한 배분
 * 방법(배분 기준 값의 비중, 단독 업무 규칙, 균등 배분 규칙)은 셀의 기간마다 다를 수 있으므로, 설명은 배분 방법을
 * 적지 않고, 금액 근거를 안내한다.
 */
function allocationHintOf(option: OptionOverviewDto): string | undefined {
  switch (option.kind) {
    case 'gpu':
      return COPY.matrix.sharedAllocationHint
    case 'seat':
      return COPY.matrix.seatAllocationHint
    case 'api':
      return option.fixedCostAllocation ? COPY.matrix.apiAllocationHint : undefined
  }
}

/**
 * 열 제목 아래에 표시하는 대안 유형이다. GPU 대안은 적용한 단가 조건을, 좌석형 대안은 적용한 결제 방식을 함께
 * 표시한다. 화면은 항목마다 줄바꿈하지 않으므로 좁은 열에서는 항목 사이에서만 줄을 바꾼다.
 */
function optionMetaParts(option: OptionOverviewDto): string[] {
  if (option.kind === 'api') {
    return [COPY.matrix.optionKind.api]
  }
  if (option.kind === 'seat') {
    const billing = option.subscription?.billing
    return billing === undefined
      ? [COPY.matrix.optionKind.seat]
      : [COPY.matrix.optionKind.seat, SEAT_BILLING_LABELS[billing] ?? billing]
  }
  const condition = option.pricingCondition
  const pricing =
    condition === undefined || condition === 'purchase'
      ? COPY.matrix.purchase
      : (PRICING_CONDITION_LABELS[condition] ?? condition)
  // 하드웨어 비교에서 추가한 대안은 공통 처리량 가정이 아니라 업무별 측정 곡선으로 계산한다.
  return option.hardwareOption === undefined
    ? [COPY.matrix.optionKind.gpu, pricing]
    : [COPY.matrix.optionKind.gpu, pricing, COPY.matrix.measuredCurve]
}

function requirementLabel(workload: WorkloadOverviewDto): string {
  const tier = workload.requiredTier
  if (tier === null) {
    return COPY.matrix.tierUnset
  }
  return requiredTierText(tier)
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
