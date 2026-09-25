'use client'

import { useId, useState, type ReactNode } from 'react'
import type { FieldIssue } from '@/application/errors'
import {
  DATA_REQUIREMENTS,
  MAX_DECIMAL_TEXT_LENGTH,
  QUALITY_TIERS,
  RENTAL_PRICING_CONDITIONS,
  type QualityTier,
  type ScenarioInput,
  type ScenarioWorkloadInput,
} from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import {
  COPY,
  DATA_REQUIREMENT_LABELS,
  PRICING_CONDITION_LABELS,
  QUALITY_TIER_LABELS,
} from '@/presentation/copy'
import { percentToRatio, ratioToPercent } from '@/presentation/view-models/percent'
import styles from './scenario-panel.module.css'

interface ScenarioPanelProps {
  readonly scenario: ScenarioInput
  /** 업무 이름, 기간 이름, 기본 품질 등급을 표시하는 데 사용한다. */
  readonly overview: ScenarioOverviewDto
  readonly issues: readonly FieldIssue[]
  readonly onChange: (scenario: ScenarioInput) => void
}

const TOP_TIER: QualityTier = 'flagship'

/** 선택 상자의 값을 허용 값 목록에서 찾는다. 선택 상자는 목록에 있는 값만 만든다. */
function allowed<T extends string>(values: readonly T[], value: string): T | undefined {
  return values.find((item) => item === value)
}

/**
 * 시나리오 입력 패널이다. 모든 입력은 10진 문자열로 전달하고, 형식과 범위는 유스케이스가 필드 경로와 함께 검사한다.
 * 참여율은 백분율로 입력받아 비율로 바꾼다.
 */
export function ScenarioPanel({ scenario, overview, issues, onChange }: ScenarioPanelProps) {
  const baseId = useId()
  const [percentDrafts, setPercentDrafts] = useState<Readonly<Record<string, string>>>({})
  const issueAt = (path: string) => issues.find((issue) => issue.path === path)
  const renderedPaths = new Set<string>(['pricingCondition'])
  const field = (path: string, label: ReactNode, control: (props: ControlProps) => ReactNode) => {
    renderedPaths.add(path)
    const issue = issueAt(path)
    const id = `${baseId}-${path}`
    const errorId = `${id}-error`
    return (
      <div className={styles.field} key={path}>
        <label htmlFor={id}>{label}</label>
        {control({
          id,
          'aria-invalid': issue !== undefined,
          'aria-describedby': issue === undefined ? undefined : errorId,
        })}
        {issue === undefined ? null : (
          <p id={errorId} className={styles.error}>
            {fieldErrorText(issue)}
          </p>
        )}
      </div>
    )
  }
  const updateWorkload = (workloadId: string, change: Partial<ScenarioWorkloadInput>) =>
    onChange({
      ...scenario,
      workloads: scenario.workloads.map((item) =>
        item.workloadId === workloadId ? { ...item, ...change } : item,
      ),
    })

  const periodFields = overview.periods.map((period) =>
    field(`periods.${period.periodId}.employees`, COPY.panel.employeesOf(period.label), (props) => (
      <input
        {...props}
        className={styles.input}
        inputMode="decimal"
        maxLength={MAX_DECIMAL_TEXT_LENGTH}
        value={scenario.periods.find((item) => item.periodId === period.periodId)?.employees ?? ''}
        onChange={(event) =>
          onChange({
            ...scenario,
            periods: scenario.periods.map((item) =>
              item.periodId === period.periodId ? { ...item, employees: event.target.value } : item,
            ),
          })
        }
      />
    )),
  )

  const workloadFieldsets = overview.workloads.map((workload) => {
    const entry = scenario.workloads.find((item) => item.workloadId === workload.workloadId)
    if (entry === undefined) {
      return null
    }
    const hidden = <span className={styles.srOnly}>{workload.name} </span>
    const base = `workloads.${workload.workloadId}`
    return (
      <fieldset key={workload.workloadId} className={styles.workload}>
        <legend>{workload.name}</legend>
        {field(
          `${base}.requiredTier`,
          <>
            {hidden}
            {COPY.panel.requiredTier}
          </>,
          (props) => (
            <select
              {...props}
              className={styles.input}
              value={entry.requiredTier ?? ''}
              onChange={(event) =>
                updateWorkload(workload.workloadId, {
                  requiredTier: allowed(QUALITY_TIERS, event.target.value) ?? null,
                })
              }
            >
              <option value="">{COPY.panel.tierUnset}</option>
              {QUALITY_TIERS.map((tier) => (
                <option key={tier} value={tier}>
                  {requirementText(tier)}
                </option>
              ))}
            </select>
          ),
        )}
        <p className={styles.hint}>
          {COPY.panel.defaultTier(requirementText(workload.defaultRequiredTier))}
        </p>
        {field(
          `${base}.dataRequirement`,
          <>
            {hidden}
            {COPY.panel.dataRequirement}
          </>,
          (props) => (
            <select
              {...props}
              className={styles.input}
              value={entry.dataRequirement}
              onChange={(event) => {
                const dataRequirement = allowed(DATA_REQUIREMENTS, event.target.value)
                if (dataRequirement !== undefined) {
                  updateWorkload(workload.workloadId, { dataRequirement })
                }
              }}
            >
              {DATA_REQUIREMENTS.map((value) => (
                <option key={value} value={value}>
                  {DATA_REQUIREMENT_LABELS[value] ?? value}
                </option>
              ))}
            </select>
          ),
        )}
        <div className={styles.rates}>
          {overview.periods.map((period) => {
            const path = `${base}.participationRates.${period.periodId}`
            const ratio = entry.participationRates[period.periodId] ?? ''
            return field(
              path,
              <>
                {hidden}
                {COPY.panel.participation(period.label)}
              </>,
              (props) => (
                <input
                  {...props}
                  className={styles.input}
                  inputMode="decimal"
                  maxLength={MAX_DECIMAL_TEXT_LENGTH}
                  value={percentDrafts[path] ?? ratioToPercent(ratio)}
                  onChange={(event) => {
                    const text = event.target.value
                    setPercentDrafts((drafts) => ({ ...drafts, [path]: text }))
                    updateWorkload(workload.workloadId, {
                      participationRates: {
                        ...entry.participationRates,
                        [period.periodId]: percentToRatio(text),
                      },
                    })
                  }}
                />
              ),
            )
          })}
        </div>
      </fieldset>
    )
  })

  const pricing = field('pricingCondition', COPY.panel.pricingCondition, (props) => (
    <select
      {...props}
      className={styles.input}
      value={scenario.pricingCondition}
      onChange={(event) => {
        const pricingCondition = allowed(RENTAL_PRICING_CONDITIONS, event.target.value)
        if (pricingCondition !== undefined) {
          onChange({ ...scenario, pricingCondition })
        }
      }}
    >
      {RENTAL_PRICING_CONDITIONS.map((value) => (
        <option key={value} value={value}>
          {PRICING_CONDITION_LABELS[value] ?? value}
        </option>
      ))}
    </select>
  ))
  const otherIssues = issues.filter((issue) => !renderedPaths.has(issue.path))

  return (
    <form
      className={styles.panel}
      aria-label={COPY.panel.label}
      onSubmit={(event) => event.preventDefault()}
    >
      {otherIssues.length === 0 ? null : (
        <div role="alert" className={styles.alert}>
          <ul>
            {otherIssues.map((issue) => (
              <li key={`${issue.path}-${issue.code}`}>
                {issueSubject(issue.path, overview)}: {fieldErrorText(issue)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className={styles.group}>
        {pricing}
        <p className={styles.hint}>{COPY.panel.pricingHint}</p>
      </div>
      <fieldset className={styles.group}>
        <legend>{COPY.panel.employees}</legend>
        {periodFields}
      </fieldset>
      <div className={styles.group}>
        <h2 className={styles.heading}>{COPY.panel.workloads}</h2>
        {workloadFieldsets}
      </div>
    </form>
  )
}

interface ControlProps {
  readonly id: string
  readonly 'aria-invalid': boolean
  readonly 'aria-describedby': string | undefined
}

function requirementText(tier: QualityTier): string {
  const label = QUALITY_TIER_LABELS[tier] ?? tier
  return tier === TOP_TIER ? label : COPY.matrix.tierAtLeast(label)
}

function fieldErrorText(issue: FieldIssue): string {
  const { errors } = COPY.panel
  switch (issue.code) {
    case 'MISSING':
      return errors.MISSING
    case 'INVALID_DECIMAL':
      return errors.INVALID_DECIMAL
    case 'TOO_LONG':
      return errors.TOO_LONG
    case 'OUT_OF_RANGE':
      return issue.path.includes('.participationRates.')
        ? errors.participationRange
        : errors.employeesRange
    case 'INELIGIBLE_OPTION':
      return errors.INELIGIBLE_OPTION
    case 'UNKNOWN_OPTION':
      return errors.UNKNOWN_OPTION
    default:
      return issue.message
  }
}

/** 입력 항목에 연결할 수 없는 오류의 대상 이름이다. 선택 오류는 업무 이름으로 표시한다. */
function issueSubject(path: string, overview: ScenarioOverviewDto): string {
  const [key = '', workloadId = ''] = path.split('.')
  const workload = overview.workloads.find((item) => item.workloadId === workloadId)
  if (workload === undefined) {
    return path
  }
  return key === 'baselineSelection'
    ? `${COPY.panel.baselinePrefix} · ${workload.name}`
    : workload.name
}
