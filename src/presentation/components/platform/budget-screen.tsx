'use client'
import Link from 'next/link'
import { useState } from 'react'
import type {
  BaselineListDto,
  BaselineDto,
  ForecastComparisonDto,
} from '@/application/platform/dtos/budgets'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import type { ForecastChangeKind, ComparisonIssue } from '@/application/platform/dtos/budgets'
import { CostValueCell } from '../cost-value-cell'
import { storedCostOf, storedCostText } from '@/presentation/view-models/stored-report-view'
import {
  changeRateText,
  formatLocalDateTime,
  formatMoneyFull,
} from '@/presentation/view-models/format'
import { userDisplayName } from '@/presentation/view-models/user-label'
import { changedInputLabel } from '@/presentation/view-models/project-input-label'
import { COMPONENT_LABELS } from '@/presentation/copy'
import { PlatformTable } from './platform-table'
import { BaselineReasonDialog } from './baseline-reason-dialog'
import { RunStatus } from './run-status'
import styles from './platform-projects.module.css'

export interface BudgetScreenProps {
  readonly project: ProjectDto
  readonly baselines: BaselineListDto
  readonly comparison: ForecastComparisonDto | null
  readonly canApprove: boolean
  readonly onSelectBaseline: (id: string) => void
  readonly onApprove: (reason: string, idempotencyKey: string) => Promise<void>
  readonly onWithdraw: (reason: string, idempotencyKey: string) => Promise<void>
  readonly onConflict: () => void
  readonly onSelectRun?: (runId: string) => void
  readonly runs?: readonly { readonly id: string; readonly label: string }[]
}
const KINDS: Readonly<Record<ForecastChangeKind, string>> = {
  no_change: '같은 조건',
  assumption_change: '사용량 가정 변경',
  price_refresh: '가격 갱신',
  engine_change: '계산 엔진 변경',
  mixed_change: '여러 조건 변경',
}
const STATUS = { approved: '승인', superseded: '대체', withdrawn: '철회' } as const
const ISSUE: Readonly<Record<string, string>> = {
  INCOMPLETE_RESULT: '미산정 비용이나 완료하지 못한 실행이 있어 비교할 수 없다.',
  CURRENCY_MISMATCH: '계산 통화가 달라 비교할 수 없다.',
  HORIZON_MISMATCH: '기간 구성이 달라 비교할 수 없다.',
  WORKLOAD_SCOPE_MISMATCH: '업무 범위가 달라 비교할 수 없다.',
  COST_SCOPE_CHANGED:
    '배포 방식이나 비용 포함 범위가 달라졌다. 차이를 가격만의 효과로 해석할 수 없다.',
}

/** 서버 비교 DTO를 표시한다. 금액과 비교 가능성을 화면에서 다시 계산하지 않는다. */
export function BudgetScreen(props: BudgetScreenProps) {
  const [dialog, setDialog] = useState<'approve' | 'withdraw' | null>(null)
  const comparison = props.comparison,
    current = props.baselines.current
  const baseline = comparison?.baseline ?? current
  const forecast = comparison?.forecast
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <Link href={`/projects/${props.project.id}`}>{props.project.name}</Link>
          <h1>승인 예산</h1>
          <p>승인 당시 금액과 최근 개정본 전망을 비교한다.</p>
        </div>
        {props.canApprove ? (
          <div className={styles.actions}>
            {forecast ? (
              <button
                type="button"
                disabled={forecast.status !== 'completed' || forecast.completeness !== 'complete'}
                onClick={() => setDialog('approve')}
              >
                전망을 승인 예산으로 승인
              </button>
            ) : null}
            {current ? (
              <button type="button" onClick={() => setDialog('withdraw')}>
                승인 예산 철회
              </button>
            ) : null}
          </div>
        ) : (
          <p>승인과 철회에는 예산 승인자 역할이 필요하다.</p>
        )}
      </header>
      {!current ? <p>승인 예산이 없다. 개정 이력에서 완전한 실행을 승인한다.</p> : null}
      <div className={styles.columns}>
        <section className={styles.panel}>
          <h2>승인 예산</h2>
          {baseline ? (
            <BaselineDetails baseline={baseline} />
          ) : (
            <Link href={`/projects/${props.project.id}`}>시나리오와 개정 이력 보기</Link>
          )}
        </section>
        <section className={styles.panel}>
          <h2>최근 개정본 전망</h2>
          {forecast ? (
            <>
              <p>
                {comparison.baseline.scenario.name} · 개정 {forecast.revision.number} ·{' '}
                {formatLocalDateTime(forecast.revision.createdAt)}
              </p>
              <RunStatus run={forecast} />
              {forecast.summary ? (
                <>
                  <p>누적 금액: {storedCostText(forecast.summary.cumulative)}</p>
                  <dl className={styles.metadata}>
                    {forecast.summary.periods.map((p) => (
                      <div key={p.periodId}>
                        <dt>{p.label}</dt>
                        <dd>
                          <CostValueCell cost={storedCostOf(p.total)} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : null}
              <p className={styles.mono}>{forecast.calculationKey}</p>
              <Link href={`/calculations/${forecast.id}/report`}>전망 실행 보고서</Link>
              {props.runs?.length ? (
                <label>
                  전망 실행 선택
                  <select value={forecast.id} onChange={(e) => props.onSelectRun?.(e.target.value)}>
                    {props.runs.map((run) => (
                      <option key={run.id} value={run.id}>
                        {run.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </>
          ) : (
            <p>승인 예산을 선택하면, 전망을 조회한다.</p>
          )}
        </section>
      </div>
      {comparison ? (
        <section className={styles.panel}>
          <h2>승인 예산과 전망</h2>
          <p>{KINDS[comparison.kind]}</p>
          {comparison.comparable ? (
            <>
              <p>금액 차이는 계산 통화 {comparison.currency} 기준이다.</p>
              <PlatformTable label="승인 예산과 전망">
                <thead>
                  <tr>
                    {['기간', '승인 예산', '최근 개정본 전망', '차이', '증감률'].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...comparison.periods,
                    { ...comparison.cumulative, periodId: 'cumulative', label: '누적' },
                  ].map((row) => (
                    <tr key={row.periodId}>
                      <th scope="row">{row.label}</th>
                      <td>
                        <Amount amount={row.baseline} currency={comparison.currency} />
                      </td>
                      <td>
                        <CostValueCell cost={storedCostOf(row.forecast)} />
                      </td>
                      <td>
                        <CostValueCell cost={storedCostOf(row.difference)} signed />
                      </td>
                      <td>
                        {row.changeRate.status === 'not_applicable'
                          ? '적용 불가 (승인 예산이 0)'
                          : changeRateText(row.changeRate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PlatformTable>
              {comparison.notes.map((note) => (
                <Issue key={note.code} issue={note} />
              ))}
            </>
          ) : (
            <ul>
              {comparison.issues.map((issue) => (
                <li key={issue.code}>{ISSUE[issue.code] ?? '비교 조건을 확인할 수 없다.'}</li>
              ))}
            </ul>
          )}
          {comparison.changedFields.length ? (
            <details>
              <summary>바뀐 입력 항목</summary>
              <PlatformTable label="전망의 입력 변경">
                <thead>
                  <tr>
                    <th scope="col">항목</th>
                    <th scope="col">승인 입력</th>
                    <th scope="col">전망 입력</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.changedFields.map((change) => (
                    <tr key={change.path}>
                      <th scope="row">{changedInputLabel(change.path)}</th>
                      <td>{valueText(change.before)}</td>
                      <td>{valueText(change.after)}</td>
                    </tr>
                  ))}
                </tbody>
              </PlatformTable>
            </details>
          ) : null}
        </section>
      ) : null}
      <section className={styles.panel}>
        <h2>승인 이력</h2>
        {props.baselines.history.length ? (
          <>
            <p>최근 승인 이력 최대 200개를 표시한다.</p>
            <PlatformTable label="승인 이력">
              <thead>
                <tr>
                  {[
                    '상태',
                    '시나리오와 개정',
                    '누적 금액',
                    '승인자와 시각',
                    '승인 사유',
                    '대체와 철회',
                    '동작',
                  ].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {props.baselines.history.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{STATUS[row.status]}</th>
                    <td>
                      {row.scenario.name} · 개정 {row.revision.number}
                    </td>
                    <td>
                      <Amount
                        amount={row.snapshot.cumulative}
                        currency={row.snapshot.calculationCurrency}
                      />
                    </td>
                    <td>
                      {userDisplayName(row.approvedBy)}
                      <br />
                      {formatLocalDateTime(row.approvedAt)}
                    </td>
                    <td>{row.approvalReason}</td>
                    <td>
                      {row.supersededAt
                        ? `대체 ${formatLocalDateTime(row.supersededAt)}`
                        : row.withdrawnAt
                          ? `${userDisplayName(row.withdrawnBy!)} · ${formatLocalDateTime(row.withdrawnAt)} · ${row.withdrawalReason}`
                          : '현재 승인'}
                    </td>
                    <td>
                      <button type="button" onClick={() => props.onSelectBaseline(row.id)}>
                        개정 {row.revision.number} 승인 비교 보기
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </PlatformTable>
          </>
        ) : (
          <p>승인 이력이 없다.</p>
        )}
      </section>
      {dialog ? (
        <BaselineReasonDialog
          mode={dialog}
          onClose={() => setDialog(null)}
          onConflict={props.onConflict}
          onSubmit={dialog === 'approve' ? props.onApprove : props.onWithdraw}
        >
          <p>
            {dialog === 'approve'
              ? `전망 개정 ${forecast?.revision.number}`
              : current?.scenario.name}
          </p>
          {current ? (
            <p>
              현재 승인 금액:{' '}
              {formatMoneyFull({
                amount: current.snapshot.cumulative,
                currency: current.snapshot.calculationCurrency,
              })}{' '}
              · 승인 {formatLocalDateTime(current.approvedAt)}
            </p>
          ) : null}
        </BaselineReasonDialog>
      ) : null}
    </div>
  )
}
function BaselineDetails({ baseline }: { readonly baseline: BaselineDto }) {
  const s = baseline.snapshot
  return (
    <>
      <p>
        {STATUS[baseline.status]} · {baseline.scenario.name} · 개정 {baseline.revision.number}
      </p>
      <p>
        누적 금액: <Amount amount={s.cumulative} currency={s.calculationCurrency} />
      </p>
      <dl className={styles.metadata}>
        {s.periods.map((p) => (
          <div key={p.periodId}>
            <dt>{p.label}</dt>
            <dd>
              <Amount amount={p.amount} currency={s.calculationCurrency} />
            </dd>
          </div>
        ))}
        {[
          ['승인자', userDisplayName(baseline.approvedBy)],
          ['승인 시각', formatLocalDateTime(baseline.approvedAt)],
          ['사유', baseline.approvalReason],
          ['기준정보', s.catalogReleaseId],
          ['엔진 버전', s.engineVersion],
          [
            '승인 당시 표시 금액',
            formatMoneyFull({ amount: s.display.cumulative, currency: s.display.currency }),
          ],
          [
            '승인 당시 환율',
            s.display.exchangeRate
              ? `${s.display.exchangeRate} · ${s.display.exchangeRateAsOf ?? '사용자 입력'}${s.display.userInput ? ' · 사용자 입력' : ''}`
              : '동일 통화',
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.mono}>{s.calculationKey}</p>
      <Link href={`/calculations/${baseline.run.id}/report`}>승인 실행 보고서</Link>
    </>
  )
}
function Amount({ amount, currency }: { readonly amount: string; readonly currency: string }) {
  return <CostValueCell cost={{ status: 'calculated', value: { amount, currency } }} />
}
function valueText(value: unknown): string {
  return value === null ? '없음' : typeof value === 'string' ? value : JSON.stringify(value)
}
function Issue({ issue }: { readonly issue: ComparisonIssue }) {
  const changes = Array.isArray(issue.details.changes)
    ? (issue.details.changes as {
        workloadName: string
        baselineOptionName: string
        forecastOptionName: string
        components: string[]
      }[])
    : []
  return (
    <details>
      <summary>{ISSUE[issue.code] ?? '비교 조건이 달라졌다.'}</summary>
      {changes.length ? (
        <ul>
          {changes.map((change, index) => (
            <li key={index}>
              {change.workloadName}: {change.baselineOptionName} → {change.forecastOptionName} ·
              바뀐 비용 항목:{' '}
              {change.components
                .map((component) => COMPONENT_LABELS[component] ?? '비용 포함 범위')
                .join(', ')}
            </li>
          ))}
        </ul>
      ) : (
        <p>표준 단가와 할인 단가의 적용 조건을 확인한다.</p>
      )}
    </details>
  )
}
