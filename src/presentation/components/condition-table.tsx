'use client'

import { Children, isValidElement, useId, useState, type ReactNode } from 'react'
import type { FieldIssue } from '@/application/errors'
import {
  DATA_REQUIREMENTS,
  DEMAND_PROFILE_FIELDS,
  MAX_DECIMAL_TEXT_LENGTH,
  QUALITY_TIERS,
  RENTAL_PRICING_CONDITIONS,
  type DemandProfileField,
  type ResponseTargetInput,
  type ScenarioInput,
  type ScenarioWorkloadInput,
} from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto, WorkloadOverviewDto } from '@/application/dtos/scenario-overview'
import { COPY, DATA_REQUIREMENT_LABELS, PRICING_CONDITION_LABELS } from '@/presentation/copy'
import {
  compactNumber,
  formatSpeed,
  groupDigits,
  requiredTierText,
} from '@/presentation/view-models/format'
import { percentToRatio, ratioToPercent } from '@/presentation/view-models/percent'
import { withDemandValue, withResponseTarget } from '@/presentation/view-models/scenario-edits'
import styles from './condition-table.module.css'
import { Panel } from './dashboard-grid'
import { ScrollRegion } from './scroll-region'

export type ConditionInput = Pick<ScenarioInput, 'periods' | 'workloads'> & {
  readonly pricingCondition: ScenarioInput['pricingCondition'] | null
}
export type ConditionOverview = Pick<ScenarioOverviewDto, 'periods' | 'workloads'>
interface ConditionTableProps<T extends ConditionInput> {
  readonly scenario: T
  /** 업무 이름, 기간 이름, 기준정보 기본값, 월 토큰 수요를 표시하는 데 사용한다. */
  readonly overview: ConditionOverview
  readonly issues: readonly FieldIssue[]
  readonly onChange: (scenario: T) => void
  readonly draft?: boolean
  readonly layout?: 'workload' | 'table'
}

interface ControlProps {
  readonly id: string
  readonly 'aria-label': string | undefined
  readonly 'aria-invalid': boolean
  readonly 'aria-describedby': string | undefined
}

interface FieldOptions {
  /** true면 입력 위에 이름을 표시한다. false면 표의 열 제목이 이름을 대신하고 aria-label로 이름을 붙인다. */
  readonly visibleLabel?: boolean
  /** 입력의 설명이다. 오류 문구 다음에 읽는다. */
  readonly note?: ReactNode
  /**
   * 입력 아래의 설명 줄에서 설명 앞에 배치하는 버튼이다. 버튼을 입력 옆에 배치하면 표의 열 폭이 버튼 폭과 간격만큼(28px)
   * 늘어나 1440px 화면에서 조건 표가 넘치므로, 설명 줄에 배치한다.
   */
  readonly action?: ReactNode
}

/** 응답 속도 목표의 입력 항목이다. 출력 토큰 수, 완료 시간 순서로 표시한다. */
const RESPONSE_TARGET_FIELDS = ['outputTokens', 'completionSeconds'] as const

/**
 * 짧은 값을 입력하는 수요 가정 항목이다. 이 항목과 참여율, 응답 속도 목표의 입력 칸은 좁은 입력 칸(`data-size`가
 * 'compact')으로 표시해, 1440px 화면에서도 조건 표가 가로로 넘치지 않고 월 토큰 수요 열까지 보이게 한다. 반면 요청당
 * 입력·출력 토큰 수와 사용자 수는 자릿수가 많으므로 기본 폭을 유지한다.
 */
const COMPACT_DEMAND_FIELDS: ReadonlySet<DemandProfileField> = new Set([
  'requestsPerUserPerDay',
  'multiplier',
  'workingDaysPerMonth',
])
const COMPACT = 'compact'

/** 선택 상자의 값을 허용 값 목록에서 찾는다. 선택 상자는 목록에 있는 값만 만든다. */
function allowed<T extends string>(values: readonly T[], value: string): T | undefined {
  return values.find((item) => item === value)
}

/**
 * 기간별 사용자 수 입력 열의 제목이다. 모든 업무가 같은 기준이면 그 기준의 이름을, 기준이 섞여 있으면 두 기준을
 * 함께 표시한다.
 */
function audienceGroupOf(workloads: readonly WorkloadOverviewDto[]): string {
  const { participationGroup, usersGroup, audienceGroup } = COPY.conditions
  if (workloads.every(({ userBasis }) => userBasis === 'users')) {
    return usersGroup
  }
  return workloads.some(({ userBasis }) => userBasis === 'users')
    ? audienceGroup
    : participationGroup
}

/**
 * 업무 조건과 수요 가정 표다. 업무를 행으로 두고 요구 품질 등급, 데이터 처리 조건, 기간별 참여율 또는 사용자 수, 수요 가정,
 * 응답 속도 목표, 월 토큰 수요를 한 행에 표시한다. 기준정보와 다른 수요 가정은 사용자 입력으로 강조하고 기준값으로
 * 되돌릴 수 있다. 모든 입력은 10진 문자열로 전달하고, 형식과 범위는 유스케이스가 필드 경로와 함께 검사한다.
 */
export function ConditionTable<T extends ConditionInput>({
  scenario,
  overview,
  issues,
  onChange,
  draft = false,
  layout = 'table',
}: ConditionTableProps<T>) {
  const baseId = useId()
  const headingId = `${baseId}-heading`
  const [percentDrafts, setPercentDrafts] = useState<Readonly<Record<string, string>>>({})
  const renderedPaths = new Set<string>()
  const field = (
    path: string,
    label: string,
    control: (props: ControlProps) => ReactNode,
    { visibleLabel = layout === 'workload', note, action }: FieldOptions = {},
  ) => {
    renderedPaths.add(path)
    const issue = issues.find((item) => item.path === path)
    const id = `${baseId}-${path}`
    const errorId = `${id}-error`
    const noteId = `${id}-note`
    const describedBy = [
      ...(issue === undefined ? [] : [errorId]),
      ...(note === undefined ? [] : [noteId]),
    ].join(' ')
    return (
      <div className={styles.field}>
        {visibleLabel ? (
          <label htmlFor={id} className={styles.label}>
            {label}
          </label>
        ) : null}
        <div className={styles.control}>
          {control({
            id,
            'aria-label': visibleLabel ? undefined : label,
            'aria-invalid': issue !== undefined,
            'aria-describedby': describedBy === '' ? undefined : describedBy,
          })}
        </div>
        {issue === undefined ? null : (
          <p id={errorId} className={styles.error}>
            {fieldErrorText(issue)}
          </p>
        )}
        {note === undefined && action === undefined ? null : (
          <div className={styles.noteRow}>
            {action}
            {note === undefined ? null : (
              <p id={noteId} className={styles.note}>
                {note}
              </p>
            )}
          </div>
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

  const globals = (
    <div className={styles.globals}>
      {field(
        'pricingCondition',
        COPY.conditions.pricingCondition,
        (props) => (
          <select
            {...props}
            className={styles.input}
            value={scenario.pricingCondition ?? ''}
            onChange={(event) => {
              const pricingCondition = allowed(RENTAL_PRICING_CONDITIONS, event.target.value)
              if (pricingCondition !== undefined) {
                onChange({ ...scenario, pricingCondition })
              }
            }}
          >
            {draft ? <option value="">단가 조건 미선택</option> : null}
            {RENTAL_PRICING_CONDITIONS.map((value) => (
              <option key={value} value={value}>
                {PRICING_CONDITION_LABELS[value] ?? value}
              </option>
            ))}
          </select>
        ),
        { visibleLabel: true, note: COPY.conditions.pricingHint },
      )}
      {overview.periods.map((period) => (
        <div key={period.periodId} className={styles.employees}>
          {field(
            `periods.${period.periodId}.employees`,
            COPY.conditions.employeesOf(period.label),
            (props) => (
              <input
                {...props}
                className={styles.input}
                inputMode="decimal"
                maxLength={MAX_DECIMAL_TEXT_LENGTH}
                value={
                  scenario.periods.find((item) => item.periodId === period.periodId)?.employees ??
                  ''
                }
                onChange={(event) =>
                  onChange({
                    ...scenario,
                    periods: scenario.periods.map((item) =>
                      item.periodId === period.periodId
                        ? { ...item, employees: event.target.value }
                        : item,
                    ),
                  })
                }
              />
            ),
            { visibleLabel: true },
          )}
        </div>
      ))}
    </div>
  )

  const demandField = (
    workload: WorkloadOverviewDto,
    entry: ScenarioWorkloadInput,
    key: DemandProfileField,
  ) => {
    const label = `${workload.name} ${COPY.conditions.demandFields[key]}`
    const { defaultValue } = workload.demandProfile[key]
    const entered = entry.demand?.[key]
    const userInput = entered !== undefined && entered !== defaultValue
    const change = (value: string | undefined) =>
      onChange(withDemandValue(scenario, workload.workloadId, key, value))
    return field(
      `workloads.${workload.workloadId}.demand.${key}`,
      label,
      (props) => (
        <input
          {...props}
          className={styles.input}
          data-size={COMPACT_DEMAND_FIELDS.has(key) ? COMPACT : undefined}
          data-user-input={userInput}
          data-draft={draft || undefined}
          inputMode="decimal"
          maxLength={MAX_DECIMAL_TEXT_LENGTH}
          value={entered ?? (draft ? '' : defaultValue)}
          onChange={(event) => {
            const text = event.target.value
            change(!draft && text === defaultValue ? undefined : text)
          }}
        />
      ),
      userInput || draft
        ? {
            note: (
              <>
                {!draft ? (
                  <span className={styles.srOnly}>{COPY.conditions.userInput} </span>
                ) : null}{' '}
                {draft
                  ? `참고값 ${groupDigits(defaultValue)}`
                  : COPY.conditions.defaultValue(groupDigits(defaultValue))}
              </>
            ),
            action: (
              <button
                type="button"
                className={styles.reset}
                aria-label={draft ? `${label} 참고값 적용` : COPY.conditions.reset(label)}
                title={draft ? `${label} 참고값 적용` : COPY.conditions.reset(label)}
                onClick={() => change(draft ? defaultValue : undefined)}
              >
                <span aria-hidden="true">{draft ? '적용' : '↺'}</span>
              </button>
            ),
          }
        : {},
    )
  }

  /**
   * 응답 속도 목표 입력이다. 완료 시간 입력에는 유스케이스가 계산한 응답 속도를 설명으로 붙인다. 입력에 오류가 있으면
   * 화면은 마지막으로 계산한 개요를 계속 사용하므로, 개요의 목표와 현재 입력이 수치로 같을 때만 설명을 표시한다.
   */
  const responseTargetField = (
    workload: WorkloadOverviewDto,
    entry: ScenarioWorkloadInput,
    key: keyof ResponseTargetInput,
  ) => {
    const base = `workloads.${workload.workloadId}.responseTarget`
    const target = workload.responseTarget
    const entered = entry.responseTarget
    const calculated =
      target !== undefined &&
      entered !== undefined &&
      sameNumber(target.outputTokens, entered.outputTokens) &&
      sameNumber(target.completionSeconds, entered.completionSeconds)
    const speed =
      key === 'completionSeconds' && calculated
        ? COPY.conditions.responseSpeed(formatSpeed(target.interactivity))
        : undefined
    return field(
      `${base}.${key}`,
      `${workload.name} ${COPY.conditions.responseTargetFields[key]}`,
      (props) => (
        <input
          {...props}
          className={styles.input}
          data-size={COMPACT}
          inputMode="decimal"
          maxLength={MAX_DECIMAL_TEXT_LENGTH}
          value={entry.responseTarget?.[key] ?? ''}
          onChange={(event) =>
            onChange(withResponseTarget(scenario, workload.workloadId, key, event.target.value))
          }
        />
      ),
      speed === undefined ? {} : { note: speed },
    )
  }

  const rows = overview.workloads.map((workload) => {
    const entry = scenario.workloads.find((item) => item.workloadId === workload.workloadId)
    if (entry === undefined) {
      return null
    }
    const base = `workloads.${workload.workloadId}`
    const row = (
      <tr key={workload.workloadId}>
        <th scope="row" className={styles.workload} title={workload.description}>
          {workload.name}
        </th>
        <td>
          {field(
            `${base}.requiredTier`,
            `${workload.name} ${COPY.conditions.requiredTier}`,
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
                <option value="">{COPY.conditions.tierUnset}</option>
                {QUALITY_TIERS.map((tier) => (
                  <option key={tier} value={tier}>
                    {requiredTierText(tier)}
                  </option>
                ))}
              </select>
            ),
            entry.requiredTier === workload.defaultRequiredTier
              ? {}
              : {
                  note: COPY.conditions.defaultTier(requiredTierText(workload.defaultRequiredTier)),
                },
          )}
        </td>
        <td className={styles.dataColumn}>
          {field(
            `${base}.dataRequirement`,
            `${workload.name} ${COPY.conditions.dataRequirement}`,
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
        </td>
        {overview.periods.map((period) =>
          workload.userBasis === 'users' ? (
            <td key={`users-${period.periodId}`}>
              {field(
                `${base}.users.${period.periodId}`,
                `${workload.name} ${COPY.conditions.users(period.label)}`,
                (props) => (
                  <input
                    {...props}
                    className={styles.input}
                    inputMode="decimal"
                    maxLength={MAX_DECIMAL_TEXT_LENGTH}
                    value={entry.users?.[period.periodId] ?? ''}
                    onChange={(event) =>
                      updateWorkload(workload.workloadId, {
                        users: { ...entry.users, [period.periodId]: event.target.value },
                      })
                    }
                  />
                ),
              )}
            </td>
          ) : (
            <td key={`rate-${period.periodId}`}>
              {field(
                `${base}.participationRates.${period.periodId}`,
                `${workload.name} ${COPY.conditions.participation(period.label)}`,
                (props) => {
                  const path = `${base}.participationRates.${period.periodId}`
                  const ratio = entry.participationRates?.[period.periodId] ?? ''
                  return (
                    <input
                      {...props}
                      className={styles.input}
                      data-size={COMPACT}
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
                  )
                },
              )}
            </td>
          ),
        )}
        {DEMAND_PROFILE_FIELDS.map((key) => (
          <td key={key}>{demandField(workload, entry, key)}</td>
        ))}
        {RESPONSE_TARGET_FIELDS.map((key) => (
          <td key={`target-${key}`}>{responseTargetField(workload, entry, key)}</td>
        ))}
        {overview.periods.map((period) => {
          const demand = workload.demand.find((item) => item.periodId === period.periodId)
          return (
            <td
              key={`tokens-${period.periodId}`}
              className={styles.tokens}
              title={
                demand === undefined
                  ? undefined
                  : COPY.tokens(groupDigits(demand.monthlyTotalTokens))
              }
            >
              {demand === undefined ? null : compactNumber(demand.monthlyTotalTokens)}
            </td>
          )
        })}
      </tr>
    )
    if (layout === 'table') return row
    // ponytail: 표의 고정 열 순서를 재사용한다. 입력 열이 추가되면 이 구획의 범위도 함께 갱신한다.
    const cells = Children.toArray(row.props.children)
      .slice(1)
      .map((cell) => (isValidElement<{ children: ReactNode }>(cell) ? cell.props.children : null))
    const audienceEnd = 2 + overview.periods.length,
      demandEnd = audienceEnd + DEMAND_PROFILE_FIELDS.length,
      responseEnd = demandEnd + RESPONSE_TARGET_FIELDS.length
    return (
      <section
        key={workload.workloadId}
        className={styles.workloadSections}
        aria-label={`${workload.name} 업무 조건`}
      >
        <h3>{workload.name}</h3>
        <fieldset>
          <legend>1. 사용자와 사용량</legend>
          {cells.slice(2, demandEnd)}
        </fieldset>
        <fieldset>
          <legend>2. 품질·데이터·속도</legend>
          {cells.slice(0, 2)}
          {cells.slice(demandEnd, responseEnd)}
        </fieldset>
        <details>
          <summary>3. 가정 근거</summary>
          <p>
            참고값은 선택한 항목에만 적용한다. 직접 입력한 값과 출처의 참고값을 구분하여 검토한다.
          </p>
          {DEMAND_PROFILE_FIELDS.map((field) => (
            <p key={field}>
              {COPY.conditions.demandFields[field]}: {workload.demandProfile[field].defaultValue} ·{' '}
              {workload.demandProfile[field].sourceRef ?? '기준자료 참고값'}
            </p>
          ))}
        </details>
        <p>
          월 수요:{' '}
          {workload.demand.length === 0
            ? '계산 조건 입력 필요'
            : workload.demand
                .map((value) => `${value.periodId}: ${compactNumber(value.monthlyTotalTokens)}`)
                .join(' · ')}
        </p>
      </section>
    )
  })

  const otherIssues = issues.filter((issue) => !renderedPaths.has(issue.path))
  const periodCount = overview.periods.length
  return (
    <Panel labelledBy={headingId}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          {COPY.conditions.heading}
        </h2>
        {globals}
      </div>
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
      {layout === 'workload' ? (
        rows
      ) : (
        <ScrollRegion
          label={COPY.scrollRegion.table(COPY.conditions.caption)}
          className={styles.tableWrap}
        >
          <table className={styles.table}>
            <caption className={styles.srOnly}>{COPY.conditions.caption}</caption>
            <thead>
              <tr>
                <th rowSpan={2}>{COPY.conditions.workloadColumn}</th>
                <th rowSpan={2}>{COPY.conditions.requiredTier}</th>
                <th rowSpan={2}>{COPY.conditions.dataRequirement}</th>
                <th colSpan={periodCount} className={styles.group}>
                  {audienceGroupOf(overview.workloads)}
                </th>
                <th colSpan={DEMAND_PROFILE_FIELDS.length} className={styles.group}>
                  {COPY.conditions.demandGroup}
                </th>
                <th colSpan={RESPONSE_TARGET_FIELDS.length} className={styles.group}>
                  {COPY.conditions.responseTargetGroup}
                </th>
                <th colSpan={periodCount} className={styles.group}>
                  {COPY.conditions.monthlyTokensGroup}
                </th>
              </tr>
              <tr>
                {overview.periods.map((period) => (
                  <th key={`rate-${period.periodId}`}>{period.label}</th>
                ))}
                {DEMAND_PROFILE_FIELDS.map((key) => (
                  <th key={key}>{COPY.conditions.demandFields[key]}</th>
                ))}
                {RESPONSE_TARGET_FIELDS.map((key) => (
                  <th key={`target-${key}`}>{COPY.conditions.responseTargetHeaders[key]}</th>
                ))}
                {overview.periods.map((period) => (
                  <th key={`tokens-${period.periodId}`} className={styles.tokensHeader}>
                    {period.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{rows}</tbody>
          </table>
        </ScrollRegion>
      )}
      <p className={styles.hint}>{draft ? COPY.workloads.assumptionHint : COPY.conditions.hint}</p>
    </Panel>
  )
}

/** 두 10진 문자열이 같은 수치인지 확인한다. 빈 문자열은 입력하지 않은 값이므로 어떤 값과도 같지 않다. */
function sameNumber(left: string, right: string): boolean {
  return left.trim() !== '' && right.trim() !== '' && Number(left) === Number(right)
}

function fieldErrorText(issue: FieldIssue): string {
  const { errors } = COPY.conditions
  switch (issue.code) {
    case 'MISSING':
      return errors.MISSING
    case 'INVALID_DECIMAL':
      return errors.INVALID_DECIMAL
    case 'TOO_LONG':
      return errors.TOO_LONG
    case 'OUT_OF_RANGE':
      return rangeText(issue.path)
    case 'EXCEEDS_EMPLOYEES':
      return errors.EXCEEDS_EMPLOYEES
    case 'INELIGIBLE_OPTION':
      return errors.INELIGIBLE_OPTION
    case 'UNKNOWN_OPTION':
      return errors.UNKNOWN_OPTION
    default:
      return issue.message
  }
}

/** 범위 오류 문구다. 참여율, 배수, 월 근무일, 응답 속도 목표는 허용 범위가 달라 문구를 구분한다. */
function rangeText(path: string): string {
  const { errors } = COPY.conditions
  if (path.includes('.participationRates.')) {
    return errors.participationRange
  }
  if (path.endsWith('.responseTarget.outputTokens')) {
    return errors.outputTokensRange
  }
  if (path.endsWith('.responseTarget.completionSeconds')) {
    return errors.secondsRange
  }
  if (path.endsWith('.demand.multiplier')) {
    return errors.positiveRange
  }
  return path.endsWith('.demand.workingDaysPerMonth') ? errors.daysRange : errors.nonNegativeRange
}

/** 입력 항목에 연결할 수 없는 오류의 대상 이름이다. 선택 오류는 업무 이름으로 표시한다. */
function issueSubject(path: string, overview: ConditionOverview): string {
  const [key = '', workloadId = ''] = path.split('.')
  const workload = overview.workloads.find((item) => item.workloadId === workloadId)
  if (workload === undefined) {
    return path
  }
  return key === 'baselineSelection'
    ? `${COPY.conditions.baselinePrefix} · ${workload.name}`
    : workload.name
}
