import { useId } from 'react'
import type { CrossoverViewDto } from '@/application/dtos/crossover-view'
import type { FieldIssue } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import {
  SLIDER_STEPS,
  sliderToUsage,
  usageToSlider,
} from '@/presentation/view-models/crossover-chart'
import { compactNumber, formatSpeed, formatTokens } from '@/presentation/view-models/format'
import styles from './crossover-controls.module.css'

interface CrossoverControlsProps {
  readonly view: CrossoverViewDto
  readonly optionName: (optionId: string) => string
  readonly workloadName: (workloadId: string) => string
  readonly selfHostOptionId: string
  /** 시나리오에 처리량 곡선이 있으면 true다. 분석 조건의 처리량 값은 곡선을 대체한다. */
  readonly scenarioHasCurve: boolean
  /**
   * 자체 운영 대안이 업무별 측정 곡선을 사용하는 하드웨어 대안이면, true다. 처리량 값은 적용하지 않으므로, 입력 칸을
   * 잠그고, 측정 곡선의 처리량을 표시한다.
   */
  readonly measuredSelfHost?: boolean
  /** 선택한 월 사용량이다. 계산이 끝나기 전에도 막대가 바로 움직이도록 조작 값을 쓴다. */
  readonly monthlyTokens: string
  readonly throughputText: string
  readonly operatingCostText: string
  readonly issues: readonly FieldIssue[]
  readonly onSelfHostChange: (optionId: string) => void
  readonly onUsageChange: (monthlyTokens: string) => void
  readonly onThroughputChange: (text: string) => void
  readonly onOperatingCostChange: (text: string) => void
  readonly onReset: () => void
}

/**
 * 전환 지점 분석 조건이다. 자체 운영 대안, 월 사용량, GPU당 월 처리량, 운영 고정비를 바꾸고, 사용량에 포함한
 * 업무의 응답 속도 목표를 보여준다.
 */
export function CrossoverControls(props: CrossoverControlsProps) {
  const { view, optionName, monthlyTokens, issues } = props
  const copy = COPY.crossoverPage
  const ids = {
    select: useId(),
    slider: useId(),
    throughput: useId(),
    targets: useId(),
    operating: useId(),
  }
  const issueOf = (field: string) =>
    issues.find((issue) => issue.path === `crossover.${field}`)?.message
  const throughputIssue = issueOf('tokensPerGpuPerMonth')
  const operatingIssue = issueOf('operatingCostPerMonth')
  const hasCurve = (view.throughput.curve?.length ?? 0) > 0
  const measured = props.measuredSelfHost === true
  const curveState: CurveState = measured
    ? 'measured'
    : hasCurve
      ? 'applied'
      : props.scenarioHasCurve
        ? 'replaced'
        : 'none'
  return (
    <section aria-label={copy.controls} className={styles.controls}>
      <div className={styles.fields}>
        <div className={styles.control}>
          <label htmlFor={ids.select}>{copy.selfHostLabel}</label>
          <select
            id={ids.select}
            value={props.selfHostOptionId}
            onChange={(event) => props.onSelfHostChange(event.target.value)}
          >
            {view.selfHostCandidates.map((optionId) => (
              <option key={optionId} value={optionId}>
                {optionName(optionId)}
              </option>
            ))}
          </select>
          <span className={styles.hint}>{copy.selfHostHint}</span>
        </div>
        <div className={styles.control}>
          <div className={styles.row}>
            <label htmlFor={ids.slider}>{copy.usageLabel}</label>
            <span className={styles.readout}>{copy.usageReadout(formatTokens(monthlyTokens))}</span>
          </div>
          <input
            id={ids.slider}
            type="range"
            min={0}
            max={SLIDER_STEPS}
            step={1}
            value={usageToSlider(monthlyTokens, view.range)}
            aria-valuetext={formatTokens(monthlyTokens)}
            onChange={(event) =>
              props.onUsageChange(sliderToUsage(Number(event.target.value), view.range))
            }
          />
          <div role="group" aria-label={copy.usagePresets} className={styles.presets}>
            {view.usagePresets.map((preset) => (
              <button
                key={preset.periodId}
                type="button"
                className={styles.preset}
                aria-pressed={preset.monthlyTokens === monthlyTokens}
                onClick={() => props.onUsageChange(preset.monthlyTokens)}
              >
                {copy.presetButton(preset.label, compactNumber(preset.monthlyTokens))}
              </button>
            ))}
          </div>
        </div>
        <TextControl
          id={ids.throughput}
          label={copy.throughputLabel}
          hint={
            measured
              ? copy.throughputHintHardware
              : props.scenarioHasCurve
                ? copy.throughputHintWithCurve
                : copy.throughputHint
          }
          value={props.throughputText}
          issue={measured ? undefined : throughputIssue}
          disabled={measured}
          onChange={props.onThroughputChange}
        />
        <div className={styles.control}>
          <span id={ids.targets} className={styles.label}>
            {copy.responseTargets}
          </span>
          <ResponseTargets
            view={view}
            curveState={curveState}
            labelledBy={ids.targets}
            workloadName={props.workloadName}
          />
        </div>
        <div className={styles.group}>
          <TextControl
            id={ids.operating}
            label={copy.operatingCostLabel}
            hint={copy.operatingCostHint}
            value={props.operatingCostText}
            issue={operatingIssue}
            onChange={props.onOperatingCostChange}
          />
          <button type="button" className={styles.reset} onClick={props.onReset}>
            {copy.reset}
          </button>
        </div>
      </div>
    </section>
  )
}

/**
 * 분석에 사용한 처리량 곡선의 상태다. applied는 곡선을 사용했고, replaced는 시나리오의 곡선을 분석 조건의 처리량
 * 값이 대체했으며, none은 시나리오에 곡선이 없다. measured는 하드웨어 대안의 업무별 측정 곡선을 사용했다.
 */
type CurveState = 'applied' | 'replaced' | 'none' | 'measured'

const CURVE_STATE_HINTS: Readonly<Record<CurveState, string>> = {
  applied: COPY.crossoverPage.responseTargetsHint,
  measured: COPY.crossoverPage.responseTargetsMeasured,
  replaced: COPY.crossoverPage.responseTargetsCurveReplaced,
  none: COPY.crossoverPage.responseTargetsNoCurve,
}

/**
 * 응답 속도 목표 목록이다. 처리량 곡선을 사용하지 않았으면 목표 응답 속도를 GPU 수 산정에 반영하지 못했다고 알리고,
 * 곡선을 사용하지 않은 원인에 맞는 조치를 안내한다.
 */
function ResponseTargets({
  view,
  curveState,
  labelledBy,
  workloadName,
}: {
  readonly view: CrossoverViewDto
  readonly curveState: CurveState
  readonly labelledBy: string
  readonly workloadName: (workloadId: string) => string
}) {
  const copy = COPY.crossoverPage
  if (view.responseTargets.length === 0) {
    return <span className={styles.hint}>{copy.responseTargetsNone}</span>
  }
  return (
    <>
      <ul aria-labelledby={labelledBy} className={styles.targets}>
        {view.responseTargets.map((target) => (
          <li key={target.workloadId}>
            {copy.responseTargetItem(
              workloadName(target.workloadId),
              formatSpeed(target.interactivity),
            )}
          </li>
        ))}
      </ul>
      <span
        className={
          curveState === 'applied' || curveState === 'measured' ? styles.hint : styles.warning
        }
      >
        {CURVE_STATE_HINTS[curveState]}
      </span>
    </>
  )
}

interface TextControlProps {
  readonly id: string
  readonly label: string
  readonly hint: string
  readonly value: string
  readonly issue: string | undefined
  /** 값을 적용하지 않는 상태이면, 입력 칸을 잠근다. */
  readonly disabled?: boolean
  readonly onChange: (text: string) => void
}

function TextControl({ id, label, hint, value, issue, disabled, onChange }: TextControlProps) {
  const hintId = `${id}-hint`
  const issueId = `${id}-issue`
  return (
    <div className={styles.control}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        aria-invalid={issue !== undefined}
        aria-describedby={issue === undefined ? hintId : `${issueId} ${hintId}`}
        disabled={disabled}
        className={styles.input}
        onChange={(event) => onChange(event.target.value)}
      />
      {issue === undefined ? null : (
        <span id={issueId} className={styles.issue}>
          {issue}
        </span>
      )}
      <span id={hintId} className={styles.hint}>
        {hint}
      </span>
    </div>
  )
}
