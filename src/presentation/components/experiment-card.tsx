'use client'

import { useId, useState, type ReactNode } from 'react'
import type {
  ExperimentOutcomeDto,
  ExperimentResultDto,
  GpuOperationsBaseDto,
} from '@/application/dtos/experiments-view'
import {
  EXPERIMENT_EXAMPLE_VALUES,
  EXPERIMENT_SETTING_KEYS,
  MAX_DECIMAL_TEXT_LENGTH,
  RENTAL_PRICING_CONDITIONS,
  type ExperimentKind,
  type ExperimentSettingsInput,
  type RentalPricingCondition,
} from '@/application/dtos/scenario-input'
import type { OptionOverviewDto } from '@/application/dtos/scenario-overview'
import type { FieldIssue } from '@/application/errors'
import { COPY, PRICING_CONDITION_LABELS } from '@/presentation/copy'
import {
  experimentIssueText,
  impactText,
  missingText,
  rateText,
  selectable,
  skipReasonText,
} from '@/presentation/view-models/experiment-text'
import {
  costStatusLabel,
  formatDelta,
  formatPercent,
  tierLabel,
} from '@/presentation/view-models/format'
import {
  decimalPrecisionExceeded,
  MAX_PERCENT_TEXT_LENGTH,
  percentPrecisionExceeded,
  percentToRatio,
  ratioToPercent,
} from '@/presentation/view-models/percent'
import { EvidenceButton } from './evidence-button'
import styles from './experiment-card.module.css'
import { toneOf } from './kpi-strip'

/** 실험 하나의 설정이다. 실험 종류마다 설정 항목이 다르다. */
export type ExperimentSettings = ExperimentSettingsInput[keyof ExperimentSettingsInput]

/**
 * 실험 설정의 입력 칸이다. percent는 백분율로 입력해 비율로 기록하고, decimal은 입력한 값을 그대로 기록한다. option은
 * 하위 대안, pricing은 단가 조건을 고른다.
 */
interface FieldSpec {
  readonly field: string
  readonly type: 'percent' | 'decimal' | 'option' | 'pricing'
}

/**
 * 입력 칸 하나에 속하지 않는 오류 중 여러 입력 칸에 함께 연결할 오류다. 예를 들어 캐시 읽기와 쓰기 비중의 합이 100%를
 * 넘으면 두 칸 모두 오류 상태로 표시한다.
 */
const SHARED_ISSUE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  SHARE_SUM_EXCEEDED: ['readShare', 'writeShare'],
}

const FIELDS: Readonly<Record<ExperimentKind, readonly FieldSpec[]>> = {
  model_routing: [
    { field: 'routedOptionId', type: 'option' },
    { field: 'topShare', type: 'percent' },
  ],
  context_reduction: [{ field: 'reduction', type: 'percent' }],
  prompt_caching: [
    { field: 'readShare', type: 'percent' },
    { field: 'writeShare', type: 'percent' },
  ],
  batch_processing: [{ field: 'share', type: 'percent' }],
  commitment: [{ field: 'pricingCondition', type: 'pricing' }],
  gpu_operations: [
    { field: 'utilization', type: 'percent' },
    { field: 'headroomFactor', type: 'decimal' },
  ],
}

interface ExperimentCardProps {
  readonly result: ExperimentResultDto
  /** 화면에서 편집 중인 설정이다. 계산 결과보다 먼저 바뀌므로 입력 칸과 켜기 상태는 이 값을 표시한다. */
  readonly settings: ExperimentSettings
  /** 시나리오의 단가 조건이다. 약정 조건 실험은 이 조건을 고를 수 없다. */
  readonly pricingCondition: RentalPricingCondition
  readonly options: readonly OptionOverviewDto[]
  readonly gpuBase: GpuOperationsBaseDto
  /** 계산 결과가 편집 중인 설정보다 이전 입력 기준이면 true다. */
  readonly stale: boolean
  readonly workloadName: (workloadId: string) => string
  readonly optionName: (optionId: string) => string
  readonly onToggle: (enabled: boolean) => void
  readonly onValueChange: (field: string, value: string) => void
  readonly onWorkloadChange: (workloadId: string, checked: boolean) => void
  /** 지정하면 계산 결과 옆에 금액의 근거 보기 버튼을 둔다. */
  readonly onShowEvidence?: (() => void) | undefined
}

/**
 * 카드 머리글에 표시하는 상태다. 값을 입력해야 하지만 현재 선택 조합에 적용할 수 있는 업무가 없으면, 입력으로 해결할 수
 * 없으므로 '입력 필요' 대신 적용할 업무가 없다고 표시한다.
 */
function displayStatusOf(result: ExperimentResultDto): string {
  return result.status === 'needs_input' && !result.applicability.some(selectable)
    ? 'unavailable'
    : result.status
}

/**
 * 모든 입력 칸에 예시 값이 있는 실험의 예시 값이다. 하위 대안이나 단가 조건을 골라야 하는 실험은 예시 값을 적용할 수 없으므로
 * undefined다.
 */
function applicableExamples(kind: ExperimentKind): Readonly<Record<string, string>> | undefined {
  const examples = EXPERIMENT_EXAMPLE_VALUES[kind]
  if (examples === undefined) return undefined
  return FIELDS[kind].every(({ field }) => examples[field] !== undefined) ? examples : undefined
}

/** 입력한 값이 모두 예시 값과 같으면 true다. 10진 문자열은 값으로 비교한다. */
function usesExamples(
  settings: ExperimentSettings,
  examples: Readonly<Record<string, string>> | undefined,
): boolean {
  if (examples === undefined) return false
  return Object.entries(examples).every(([field, example]) => {
    const value = valueOf(settings, field)
    return value !== '' && Number(value) === Number(example)
  })
}

/** 설정 항목의 문자열 값이다. 설정이 없거나 항목이 없으면 빈 문자열이다. */
function valueOf(settings: ExperimentSettings, field: string): string {
  const value = (settings as Readonly<Record<string, unknown>> | undefined)?.[field]
  return typeof value === 'string' ? value : ''
}

/**
 * 비용 절감 실험 하나의 설정 카드다. 머리글에서 실험을 켜고 끄며, 켠 실험은 입력 칸, 적용 업무, 입력할 값, 계산 결과를
 * 표시한다. 적용할 수 없는 업무는 사유를 표시하고 고를 수 없게 한다. 이미 고른 업무는 사유가 생겨도 뺄 수 있도록
 * 선택을 유지한다.
 */
export function ExperimentCard(props: ExperimentCardProps) {
  const { result, settings, stale, onToggle } = props
  const baseId = useId()
  const nameId = `${baseId}-name`
  const copy = COPY.experiments
  const name = copy.names[result.kind] ?? result.kind
  const enabled = settings?.enabled === true
  const status = displayStatusOf(result)
  return (
    <section
      aria-labelledby={nameId}
      className={styles.card}
      data-kind={result.kind}
      data-enabled={enabled}
      data-stale={stale}
    >
      <div className={styles.header}>
        <label className={styles.toggleTarget}>
          <input
            type="checkbox"
            className={styles.toggle}
            checked={enabled}
            aria-label={copy.toggle(name)}
            onChange={(event) => onToggle(event.target.checked)}
          />
        </label>
        <h3 id={nameId} className={styles.name}>
          {name}
        </h3>
        <span className={styles.status} data-status={status}>
          {copy.statuses[status] ?? status}
        </span>
      </div>
      <p className={styles.description}>{copy.descriptions[result.kind]}</p>
      {enabled ? <CardBody {...props} baseId={baseId} /> : null}
    </section>
  )
}

function CardBody({
  result,
  settings,
  pricingCondition,
  options,
  gpuBase,
  workloadName,
  optionName,
  onValueChange,
  onWorkloadChange,
  onShowEvidence,
  baseId,
}: ExperimentCardProps & { readonly baseId: string }) {
  const copy = COPY.experiments
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({})
  const settingsPath = `experiments.${EXPERIMENT_SETTING_KEYS[result.kind]}`
  const fields = FIELDS[result.kind]
  const fieldPaths = new Set(fields.map(({ field }) => `${settingsPath}.${field}`))
  const scoped = settings !== undefined && 'workloadIds' in settings
  const cardIssues = result.issues.filter((issue) => !fieldPaths.has(issue.path))
  const applicable = result.applicability.filter(selectable)
  const sourceRef = (ref: string | undefined) => (ref === undefined ? '' : copy.sourceRef(ref))
  const examples = applicableExamples(result.kind)
  const exampleOf = (spec: FieldSpec): string | undefined => {
    const example = EXPERIMENT_EXAMPLE_VALUES[result.kind]?.[spec.field]
    if (example === undefined) return undefined
    return copy.examplePlaceholder(spec.type === 'percent' ? ratioToPercent(example) : example)
  }
  const applyExamples = (values: Readonly<Record<string, string>>) => {
    setDrafts({})
    for (const [field, value] of Object.entries(values)) {
      onValueChange(field, value)
    }
  }

  const noteOf = (field: string): string | undefined => {
    switch (field) {
      case 'routedOptionId':
        return copy.routedHint
      case 'topShare':
        return copy.topShareHint
      case 'writeShare':
        return copy.cachingHint
      case 'share':
        return copy.batchHint
      case 'pricingCondition':
        return copy.commitmentHint
      case 'utilization':
        return copy.utilizationHint(
          formatPercent(gpuBase.utilization.value),
          sourceRef(gpuBase.utilization.sourceRef),
        )
      case 'headroomFactor':
        return copy.headroomHint(
          gpuBase.headroomFactor.value,
          sourceRef(gpuBase.headroomFactor.sourceRef),
        )
      default:
        return undefined
    }
  }

  // 소수 자릿수 초과는 형식 오류(INVALID_DECIMAL)로 돌아온다. 이때는 '숫자로 입력한다.' 대신 자릿수 상한을 안내한다.
  // 백분율은 비율로 바꿔 검사하므로 백분율 기준의 상한으로 안내한다.
  const issueTextOf = (spec: FieldSpec, issue: FieldIssue): string => {
    if (issue.code === 'INVALID_DECIMAL' && spec.type === 'percent') {
      const text = drafts[spec.field] ?? ratioToPercent(valueOf(settings, spec.field))
      return percentPrecisionExceeded(text) ? copy.percentPrecision : experimentIssueText(issue)
    }
    if (issue.code === 'INVALID_DECIMAL' && spec.type === 'decimal') {
      const text = drafts[spec.field] ?? valueOf(settings, spec.field)
      return decimalPrecisionExceeded(text) ? copy.decimalPrecision : experimentIssueText(issue)
    }
    return experimentIssueText(issue)
  }

  const cardIssueId = (index: number) => `${baseId}-issue-${index}`
  // 여러 입력 칸에 함께 연결할 카드 오류의 위치다.
  const sharedIssueIndexes = (field: string): number[] =>
    cardIssues.flatMap((issue, index) =>
      SHARED_ISSUE_FIELDS[issue.code]?.includes(field) === true ? [index] : [],
    )

  const control = (spec: FieldSpec, props: ControlProps): ReactNode => {
    const value = valueOf(settings, spec.field)
    switch (spec.type) {
      case 'percent':
        return (
          <input
            {...props}
            className={styles.input}
            inputMode="decimal"
            maxLength={MAX_PERCENT_TEXT_LENGTH}
            placeholder={exampleOf(spec)}
            value={drafts[spec.field] ?? ratioToPercent(value)}
            onChange={(event) => {
              const text = event.target.value
              setDrafts((current) => ({ ...current, [spec.field]: text }))
              onValueChange(spec.field, text.trim() === '' ? '' : percentToRatio(text.trim()))
            }}
          />
        )
      case 'decimal':
        return (
          <input
            {...props}
            className={styles.input}
            inputMode="decimal"
            maxLength={MAX_DECIMAL_TEXT_LENGTH}
            placeholder={exampleOf(spec)}
            value={drafts[spec.field] ?? value}
            onChange={(event) => {
              const text = event.target.value
              setDrafts((current) => ({ ...current, [spec.field]: text }))
              onValueChange(spec.field, text.trim())
            }}
          />
        )
      case 'option':
        return (
          <select
            {...props}
            className={styles.select}
            value={value}
            onChange={(event) => onValueChange(spec.field, event.target.value)}
          >
            <option value="">{copy.routedPlaceholder}</option>
            {/* 좌석형 대안은 토큰 단위 사용량을 이동할 수 없고, 하드웨어 대안은 곡선을 적용한 업무에만 사용한다. */}
            {options
              .filter((option) => option.kind !== 'seat' && option.hardwareOption === undefined)
              .map((option) => (
                <option key={option.optionId} value={option.optionId}>
                  {copy.routedOption(option.name, tierLabel(option.qualityTier))}
                </option>
              ))}
          </select>
        )
      case 'pricing':
        return (
          <select
            {...props}
            className={styles.select}
            value={value}
            onChange={(event) => onValueChange(spec.field, event.target.value)}
          >
            <option value="">{copy.pricingPlaceholder}</option>
            {RENTAL_PRICING_CONDITIONS.map((condition) => {
              const label = PRICING_CONDITION_LABELS[condition] ?? condition
              const current = condition === pricingCondition
              return (
                <option key={condition} value={condition} disabled={current}>
                  {current ? copy.currentPricing(label) : label}
                </option>
              )
            })}
          </select>
        )
    }
  }

  return (
    <div className={styles.body}>
      <div className={styles.fields}>
        {fields.map((spec) => {
          const path = `${settingsPath}.${spec.field}`
          const issue = result.issues.find((item) => item.path === path)
          const shared = sharedIssueIndexes(spec.field)
          const note = noteOf(spec.field)
          const id = `${baseId}-${spec.field}`
          const errorId = `${id}-error`
          const noteId = `${id}-note`
          const describedBy = [
            ...(issue === undefined ? [] : [errorId]),
            ...shared.map(cardIssueId),
            ...(note === undefined ? [] : [noteId]),
          ].join(' ')
          return (
            <div key={spec.field} className={styles.field}>
              <label htmlFor={id} className={styles.label}>
                {copy.fields[spec.field] ?? spec.field}
              </label>
              {control(spec, {
                id,
                'aria-invalid': issue !== undefined || shared.length > 0,
                'aria-describedby': describedBy === '' ? undefined : describedBy,
              })}
              {issue === undefined ? null : (
                <p id={errorId} className={styles.error}>
                  {issueTextOf(spec, issue)}
                </p>
              )}
              {note === undefined ? null : (
                <p id={noteId} className={styles.note}>
                  {note}
                </p>
              )}
            </div>
          )
        })}
        {examples === undefined ? null : (
          <button
            type="button"
            className={styles.exampleButton}
            onClick={() => applyExamples(examples)}
          >
            {copy.applyExamples}
          </button>
        )}
      </div>
      {scoped ? (
        <fieldset className={styles.scope}>
          <legend className={styles.legend}>{copy.fields.workloadIds}</legend>
          <ul className={styles.workloads}>
            {result.applicability.map((item) => {
              const { workloadId, skip } = item
              const checked = settings.workloadIds.includes(workloadId)
              const reasonId = `${baseId}-${workloadId}-reason`
              // 적용할 수 없는 업무는 고를 수 없게 한다. disabled 대신 aria-disabled를 사용하므로, 이미 고른 업무를
              // 해제해도 초점이 확인란에 남는다.
              const blocked = !selectable(item) && !checked
              return (
                <li key={workloadId} className={styles.workload}>
                  <label
                    className={styles.check}
                    data-skipped={skip !== undefined && item.routedOnly !== true}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-disabled={blocked ? true : undefined}
                      aria-describedby={skip === undefined ? undefined : reasonId}
                      onChange={(event) => {
                        if (!blocked) {
                          onWorkloadChange(workloadId, event.target.checked)
                        }
                      }}
                    />
                    <span>{workloadName(workloadId)}</span>
                  </label>
                  {skip === undefined ? null : (
                    <span id={reasonId} className={styles.reason}>
                      {item.routedOnly === true
                        ? copy.routedOnly(skipReasonText(skip))
                        : skipReasonText(skip)}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
          <p className={styles.note}>
            {applicable.length === 0 ? copy.noApplicable : copy.workloadsHint}
          </p>
        </fieldset>
      ) : (
        <p className={styles.note}>
          {applicable.length === 0
            ? copy.noApplicable
            : copy.applicableTo(
                applicable.map(({ workloadId }) => workloadName(workloadId)).join(', '),
              )}
        </p>
      )}
      {result.status === 'needs_input' && result.missing.length > 0 && applicable.length > 0 ? (
        <p className={styles.missing}>
          {result.kind === 'gpu_operations' && result.missing.length > 1
            ? copy.gpuHint
            : missingText(result.missing)}
        </p>
      ) : null}
      {cardIssues.map((issue, index) => (
        <p
          key={`${index}:${issue.path}:${issue.code}`}
          id={cardIssueId(index)}
          className={styles.error}
        >
          {experimentIssueText(issue)}
        </p>
      ))}
      {result.outcome === undefined ? null : (
        <OutcomeBlock
          kind={result.kind}
          outcome={result.outcome}
          example={usesExamples(settings, examples)}
          workloadName={workloadName}
          optionName={optionName}
          onShowEvidence={onShowEvidence}
        />
      )}
    </div>
  )
}

interface ControlProps {
  readonly id: string
  readonly 'aria-invalid': boolean
  readonly 'aria-describedby': string | undefined
}

/**
 * 계산한 실험의 기준 대비 차이, 적용 범위, 비용 외에 확인할 영향이다. 적용하지 않은 업무의 사유는 적용 업무 목록이
 * 표시하므로 반복하지 않는다.
 */
function OutcomeBlock({
  kind,
  outcome,
  example,
  workloadName,
  optionName,
  onShowEvidence,
}: {
  readonly kind: ExperimentKind
  readonly outcome: ExperimentOutcomeDto
  /** 예시 값으로 계산한 결과면 true다. */
  readonly example: boolean
  readonly workloadName: (workloadId: string) => string
  readonly optionName: (optionId: string) => string
  readonly onShowEvidence: (() => void) | undefined
}) {
  const copy = COPY.experiments
  const scope = outcome.scopes.find((item) => item.kind === kind)
  const difference =
    outcome.difference.status === 'calculated'
      ? formatDelta(outcome.difference.value)
      : costStatusLabel(outcome.difference.status)
  return (
    <div className={styles.outcome}>
      <div className={styles.outcomeHead}>
        <div className={styles.outcomeMain}>
          {example ? (
            <span className={styles.exampleBadge} title={copy.exampleBadgeNote}>
              {copy.exampleBadge}
            </span>
          ) : null}
          <p className={styles.outcomeLine} data-tone={toneOf(outcome.difference)}>
            {copy.outcome(difference, rateText(outcome.changeRate))}
          </p>
        </div>
        {onShowEvidence === undefined ? null : (
          <EvidenceButton
            label={COPY.experimentEvidence.experimentButton(copy.names[kind] ?? kind)}
            onClick={onShowEvidence}
          />
        )}
      </div>
      {scope === undefined ? null : (
        <>
          <p className={styles.scopeLine}>
            {copy.scope(String(scope.applied.length), String(scope.skipped.length))}
          </p>
          {scope.impacts.length === 0 ? null : (
            <div className={styles.group}>
              <p className={styles.subTitle}>{copy.impactsTitle}</p>
              <ul className={styles.list}>
                {scope.impacts.map((impact, index) => (
                  <li key={`${index}:${impact.code}`}>
                    {impactText(impact, workloadName, optionName)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}
