'use client'
import Link from 'next/link'
import { useState } from 'react'
import type {
  ComparisonAmountDto,
  ComparisonDetailDto,
  ComparisonSummaryDto,
  ComparisonTargetDto,
  PriceRefreshResultDto,
  PriceUpdateItemDto,
  PriceUpdatesDto,
} from '@/application/platform/dtos/comparisons'
import { platformErrorIssues, platformScreenError } from '@/presentation/platform/platform-error'
import {
  COMPARISON_KIND_LABELS,
  comparisonEffectLabel,
  comparisonIssueText,
  dimensionTexts,
} from '@/presentation/view-models/comparison-labels'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { storedCostOf } from '@/presentation/view-models/stored-report-view'
import { CostValueCell } from '../cost-value-cell'
import { ComparisonAmountTable, type ComparisonAmountRow } from './comparison-amount-table'
import { PlatformTable } from './platform-table'
import styles from './platform-projects.module.css'

type ComparisonKind = ComparisonSummaryDto['kind']

const listText = (items: readonly string[]) => (items.length === 0 ? '없음' : items.join(', '))

/** 가격 갱신 결과를 비교로 저장할 수 있는지 확인한다. 가격 외 변경 안내는 저장을 막지 않는다. */
function savable(result: PriceRefreshResultDto): boolean {
  return (
    result.comparison.kind !== null &&
    result.comparison.issues.every((issue) => issue.code === 'NON_PRICE_CHANGE')
  )
}

export interface PriceUpdatesPanelProps {
  readonly updates: PriceUpdatesDto
  readonly canWrite: boolean
  readonly onRefresh: (item: PriceUpdateItemDto) => Promise<PriceRefreshResultDto>
  readonly onSaveComparison: (result: PriceRefreshResultDto) => Promise<void>
}

/**
 * 프로젝트의 가격 변경 알림이다. 시나리오의 가격 버전과 현재 공개 버전의 차이를 표시하고, 새 가격으로 복제한 뒤
 * 차이의 종류(가격 효과, 엔진 효과, 전체 전망 차이)를 구분한다. 복제에 실패해도 이전 결과는 유지한다.
 */
export function PriceUpdatesPanel(props: PriceUpdatesPanelProps) {
  const [result, setResult] = useState<PriceRefreshResultDto | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  async function run(work: () => Promise<void>) {
    setPending(true)
    setError(null)
    try {
      await work()
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }
  const { items, currentReleaseId } = props.updates
  return (
    <section className={styles.panel} aria-labelledby="price-updates-title">
      <h2 id="price-updates-title">가격 변경 알림</h2>
      {items.length === 0 ? (
        <p>현재 공개 가격 버전 {currentReleaseId}과 비교해 가격이 바뀐 시나리오가 없다.</p>
      ) : (
        <>
          <p>
            현재 공개 가격 버전은 {currentReleaseId}다. 시나리오가 사용하는 대안의 가격이나 환율이
            바뀌었다.
          </p>
          {props.canWrite ? null : <p>가격 갱신 복제는 편집자 역할이 필요하다.</p>}
          <PlatformTable label="가격 변경 알림">
            <thead>
              <tr>
                {[
                  '시나리오',
                  '사용 가격 버전',
                  '가격이 바뀐 대안',
                  '중단한 대안',
                  '가격 외 변경',
                  '동작',
                ].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.revisionId}>
                  <th scope="row">
                    {item.scenarioName} 개정 {item.revisionNumber}
                  </th>
                  <td className={styles.mono}>{item.releaseId}</td>
                  <td className={styles.mono}>{listText(item.changedOptionIds)}</td>
                  <td className={styles.mono}>{listText(item.discontinuedOptionIds)}</td>
                  <td>{item.otherChanges.length === 0 ? '없음' : '환율'}</td>
                  <td>
                    {props.canWrite ? (
                      <>
                        <button
                          type="button"
                          disabled={!item.canRefresh || pending}
                          onClick={() =>
                            void run(async () => setResult(await props.onRefresh(item)))
                          }
                        >
                          새 가격으로 복제
                        </button>
                        {item.canRefresh ? null : (
                          <p>중단한 대안이 있어 복제할 수 없다. 선택 조합을 먼저 바꾼다.</p>
                        )}
                      </>
                    ) : (
                      '조회 전용'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </PlatformTable>
        </>
      )}
      {error ? <p role="alert">{error}</p> : null}
      {result ? (
        <div>
          <h3>가격 갱신 결과</h3>
          <p>
            새 시나리오:{' '}
            <Link href={`/projects/${result.scenario.projectId}/scenarios/${result.scenario.id}`}>
              {result.scenario.name}
            </Link>
          </p>
          <p>{comparisonEffectLabel(result.comparison.dimensions)}</p>
          <p>다른 조건: {dimensionTexts(result.comparison.dimensions).changed}</p>
          {result.comparison.engineBaselineRunId ? (
            <p>
              원본 실행의 계산 엔진이 현재 엔진과 달라, 원본 조건을 현재 엔진으로 다시 계산한 실행과
              비교했다.
            </p>
          ) : null}
          {result.comparison.issues.length ? (
            <ul>
              {result.comparison.issues.map((issue) => (
                <li key={issue.code}>{comparisonIssueText(issue.code)}</li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            disabled={!savable(result) || pending}
            onClick={() => void run(() => props.onSaveComparison(result))}
          >
            비교 저장
          </button>
        </div>
      ) : null}
    </section>
  )
}

export interface ComparisonRunChoice {
  readonly id: string
  readonly label: string
}
export interface CreateComparisonFields {
  readonly kind: ComparisonKind
  readonly title?: string
  readonly baselineRunId: string
  readonly runIds: readonly string[]
}

/** 프로젝트의 저장 비교 목록과 비교 만들기 양식이다. 비교 조건은 서버가 확인하고, 위반은 실행별로 표시한다. */
export function ComparisonList(props: {
  readonly projectId: string
  readonly projectName: string
  readonly comparisons: readonly ComparisonSummaryDto[]
  readonly runs: readonly ComparisonRunChoice[]
  readonly canWrite: boolean
  readonly onCreate: (fields: CreateComparisonFields) => Promise<void>
}) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <Link href={`/projects/${props.projectId}`}>{props.projectName}</Link>
          <h1>저장 비교</h1>
          <p>저장한 실행의 금액 차이를 저장 시점의 가격·엔진 참조와 함께 고정한다.</p>
        </div>
      </header>
      <section className={styles.panel}>
        {props.comparisons.length === 0 ? (
          <p>저장한 비교가 없다.</p>
        ) : (
          <PlatformTable label="저장 비교">
            <thead>
              <tr>
                {['이름', '종류', '실행', '만든 시각'].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.comparisons.map((comparison) => (
                <tr key={comparison.id}>
                  <th scope="row">
                    <Link href={`/comparisons/${comparison.id}`}>
                      {comparison.title ?? '이름 없음'}
                    </Link>
                  </th>
                  <td>{COMPARISON_KIND_LABELS[comparison.kind]}</td>
                  <td>실행 {comparison.runCount}개</td>
                  <td>{formatLocalDateTime(comparison.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </PlatformTable>
        )}
      </section>
      {props.canWrite ? (
        <CreateComparisonForm runs={props.runs} onCreate={props.onCreate} />
      ) : (
        <p>비교를 만들려면, 편집자 역할이 필요하다.</p>
      )}
    </div>
  )
}

function CreateComparisonForm(props: {
  readonly runs: readonly ComparisonRunChoice[]
  readonly onCreate: (fields: CreateComparisonFields) => Promise<void>
}) {
  const [title, setTitle] = useState(''),
    [kind, setKind] = useState<ComparisonKind>('deployment_options'),
    [baseline, setBaseline] = useState(''),
    [targets, setTargets] = useState<readonly string[]>([]),
    [pending, setPending] = useState(false),
    [error, setError] = useState<{ message: string; issues: readonly string[] } | null>(null)
  const label = (id: unknown) => props.runs.find((run) => run.id === id)?.label
  const selected = props.runs.filter((run) => run.id !== baseline && targets.includes(run.id))
  return (
    <section className={styles.panel}>
      <h2>비교 만들기</h2>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          setPending(true)
          setError(null)
          void props
            .onCreate({
              kind,
              ...(title.trim() ? { title: title.trim() } : {}),
              baselineRunId: baseline,
              runIds: [baseline, ...selected.map((run) => run.id)],
            })
            .catch((cause: unknown) =>
              setError({
                message: platformScreenError(cause).message,
                issues: platformErrorIssues(cause).map((issue) => {
                  const run = label(issue.details.runId)
                  return `${run ? `${run}: ` : ''}${comparisonIssueText(issue.code)}`
                }),
              }),
            )
            .finally(() => setPending(false))
        }}
      >
        <label>
          비교 이름
          <input maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>
          비교 종류
          <select value={kind} onChange={(event) => setKind(event.target.value as ComparisonKind)}>
            {Object.entries(COMPARISON_KIND_LABELS).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label>
          기준 실행
          <select value={baseline} onChange={(event) => setBaseline(event.target.value)}>
            <option value="">기준 실행 선택</option>
            {props.runs.map((run) => (
              <option key={run.id} value={run.id}>
                {run.label}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>비교 실행(최대 9개)</legend>
          {props.runs
            .filter((run) => run.id !== baseline)
            .map((run) => (
              <label key={run.id}>
                <input
                  type="checkbox"
                  checked={targets.includes(run.id)}
                  onChange={(event) =>
                    setTargets((current) =>
                      event.target.checked
                        ? [...current, run.id]
                        : current.filter((id) => id !== run.id),
                    )
                  }
                />
                {run.label}
              </label>
            ))}
        </fieldset>
        {error ? (
          <div role="alert">
            <p>{error.message}</p>
            {error.issues.length ? (
              <ul>
                {error.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <button
          type="submit"
          disabled={!baseline || selected.length === 0 || selected.length > 9 || pending}
        >
          비교 만들기
        </button>
      </form>
    </section>
  )
}

function amountRow(key: string, label: string, amount: ComparisonAmountDto): ComparisonAmountRow {
  return {
    key,
    label,
    baseline: storedCostOf(amount.baseline),
    target: storedCostOf(amount.target),
    difference: storedCostOf(amount.difference),
    changeRate: amount.changeRate,
  }
}

function WorkloadDifference({ row }: { readonly row: ComparisonTargetDto['workloads'][number] }) {
  if (row.status === 'option_missing') return <>비교한 대안이 없다</>
  if (row.status === 'not_estimated' || row.difference === null) return <>금액 미산정</>
  return <CostValueCell cost={storedCostOf(row.difference)} signed />
}

/** 저장한 비교의 상세다. 저장 시점의 결과 DTO를 그대로 표시하며, 금액과 비교 가능성을 다시 계산하지 않는다. */
export function ComparisonDetailView({ comparison }: { readonly comparison: ComparisonDetailDto }) {
  const runOf = (runId: string) => comparison.runs.find((run) => run.runId === runId)
  const fingerprintOf = (runId: string) =>
    comparison.referenceFingerprints.find((row) => row.runId === runId)
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <Link href={`/projects/${comparison.projectId}/comparisons`}>저장 비교 목록</Link>
          <h1>{comparison.title ?? '이름 없음'}</h1>
          <p>
            {COMPARISON_KIND_LABELS[comparison.kind]} · {formatLocalDateTime(comparison.createdAt)}{' '}
            · 계산 통화 {comparison.result.currency}
          </p>
        </div>
      </header>
      <section className={styles.panel}>
        <h2>비교 실행</h2>
        <PlatformTable label="비교 실행">
          <thead>
            <tr>
              {['역할', '시나리오', '계산 엔진', '공개 가격 버전', '계약 가격 버전'].map(
                (label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {[...comparison.runs]
              .sort((a, b) => a.position - b.position)
              .map((run) => {
                const fingerprint = fingerprintOf(run.runId)
                return (
                  <tr key={run.runId}>
                    <th scope="row">{run.isBaseline ? '기준' : '대상'}</th>
                    <td>
                      <Link href={`/calculations/${run.runId}/report`}>
                        {run.scenarioName} 개정 {run.revisionNumber}
                      </Link>
                      <Link
                        href={`/projects/${comparison.projectId}/scenarios/${run.scenarioId}?revision=${run.revisionId}`}
                      >
                        개정 이력
                      </Link>
                    </td>
                    <td>{fingerprint?.engineVersion ?? '없음'}</td>
                    <td className={styles.mono}>{fingerprint?.publicReleaseId ?? '없음'}</td>
                    <td className={styles.mono}>{fingerprint?.contractReleaseId ?? '없음'}</td>
                  </tr>
                )
              })}
          </tbody>
        </PlatformTable>
        <p className={styles.mono}>결과 해시 {comparison.resultHash}</p>
      </section>
      {comparison.result.targets.map((target) => {
        const run = runOf(target.runId)
        const name = run ? `${run.scenarioName} 개정 ${run.revisionNumber}` : target.runId
        const texts = dimensionTexts(target.dimensions)
        return (
          <section key={target.runId} className={styles.panel}>
            <h2>{name}</h2>
            <p>{comparisonEffectLabel(target.dimensions)}</p>
            <p>다른 조건: {texts.changed}</p>
            <p>같은 조건: {texts.same}</p>
            <div className={styles.tableStack}>
              <ComparisonAmountTable
                label={`${name}의 기간별 차이`}
                headers={['기준 실행', '대상 실행']}
                rows={[
                  ...target.periods.map((period) =>
                    amountRow(period.periodId, period.label, period),
                  ),
                  amountRow('cumulative', '누적', target.cumulative),
                ]}
              />
              <PlatformTable label={`${name}의 업무별 차이`}>
                <thead>
                  <tr>
                    {['업무', '기준 대안', '대상 대안', '누적 차이'].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {target.workloads.map((row) => (
                    <tr key={row.workloadId}>
                      <th scope="row">{row.workloadId}</th>
                      <td className={styles.mono}>{row.baselineOptionId ?? '없음'}</td>
                      <td className={styles.mono}>{row.targetOptionId ?? '없음'}</td>
                      <td>
                        <WorkloadDifference row={row} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PlatformTable>
            </div>
          </section>
        )
      })}
    </div>
  )
}
