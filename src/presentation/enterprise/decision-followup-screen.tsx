'use client'

import { useState } from 'react'
import type { DecisionFollowupView } from '@/application/enterprise/dtos/decision-followup'
import type { DecisionFollowupComparisonDocument } from '@/application/enterprise/dtos/decision-followup-comparison'
import type { UiWire } from '@/application/enterprise/dtos/ui-editing'
import {
  ScreenLink,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
  formatScreenAmount as amount,
} from './screen-primitives'
import chart from '@/presentation/components/period-cost-chart.module.css'
import plot from './decision-portfolio-screen.module.css'
import styles from './screens.module.css'
import editor from './enterprise-editor.module.css'
import hierarchy from './decision-hierarchy.module.css'
import { SupplyChainFollowupComparison } from './supply-chain-followup-comparison'
import { explainDecisionFollowupReason as explain } from './decision-followup-reasons'

const states = {
  planned: '실행 예정',
  in_progress: '적용 진행 중',
  applied: '적용 증거 확인',
  observing: '성과 관측 중',
  completed: '관측 완료',
  failed: '실행 실패',
  cancelled: '실행 취소',
  rolled_back: '적용 되돌림',
} as const
const outcomes = {
  partial: '일부 적용',
  applied: '적용',
  failed: '실패',
  rolled_back: '되돌림',
  observed: '관측 종료',
} as const
const costBases = {
  cash: '현금',
  period_cost: '기간 원가',
  commitment: '약정',
  incremental: '증분 비용',
  avoidable: '회피 가능 비용',
} as const
const valueKinds = {
  cash_saving: '현금 감소 주장',
  revenue: '매출 주장',
  contribution_margin: '기여이익 주장',
  capital_released: '자본 회수 주장',
  potential_labor: '잠재 인력 가치',
} as const
const valueStates = {
  draft: '초안',
  evidence_attached: '근거 첨부',
  reviewed: '검토 통과',
  finance_confirmed: '재무 확인',
  rejected: '반려',
} as const
const date = (value: string, zone: string) =>
  new Intl.DateTimeFormat('ko-KR', {
    timeZone: zone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
type Result = UiWire<DecisionFollowupComparisonDocument['result']>
const redeploymentStages = {
  planned: '계획',
  assignment_confirmed: '배정 확인',
  executed: '실행 기록',
  observed: '관측 기록',
} as const

export function DecisionFollowupRedeployment({
  result,
}: {
  readonly result?: Result['redeployment']
}) {
  if (!result || result.status === 'unknown')
    return <p>재배치 계획 미확인 · {explain(result?.reasonCode ?? 'REDEPLOYMENT_PLAN_UNPINNED')}</p>
  return (
    <section aria-label="고정 재배치 단계">
      <h3>확보한 시간의 재배치</h3>
      <p>비교에서 확보한 시간: {amount(result.availableMinutes)} 인·분</p>
      <p>
        {result.actualResultStatus === 'planned_or_synthetic'
          ? '계획 기록입니다. 실제 고객 재배치 성과로 확정하지 않습니다.'
          : '고정 관측 자료가 연결돼 있습니다. 현금 감소와 재무 확인은 별도입니다.'}
      </p>
      <ScreenTable label="재배치 단계별 시간" headings={['단계', '고정 시간']}>
        {Object.entries(result.stageMinutes).map(([stage, minutes]) => (
          <tr key={stage}>
            <th scope="row">{redeploymentStages[stage as keyof typeof redeploymentStages]}</th>
            <td>{amount(minutes)} 인·분</td>
          </tr>
        ))}
      </ScreenTable>
      <p>같은 시간이 단계별로 반복될 수 있으므로 단계별 시간을 더하지 않습니다.</p>
      <details>
        <summary>재배치의 고정 근거</summary>
        <p>
          재배치 계획: {result.planRevisionId} · {result.planPayloadHash}
        </p>
        <p>
          운영 방식: {result.operatingRevisionId} · {result.operatingPayloadHash}
        </p>
        <p>작업 시간 자료: {result.actualLaborDatasetRevisionId}</p>
      </details>
    </section>
  )
}

function MetricComparison({
  title,
  rows,
  unit,
  reason,
}: {
  readonly title: string
  readonly rows: readonly { label: string; value: string; note: string; unit?: string }[]
  readonly unit: string
  readonly reason?: string
}) {
  const [table, setTable] = useState(false)
  const plotRows = rows.filter((row) => row.label !== '원래 계획')
  const values = plotRows.map((row) => Number(row.value))
  const canPlot = values.length > 0 && values.every((value) => Number.isFinite(value) && value >= 0)
  const max = Math.max(1, ...values)
  return (
    <figure className={chart.figure} aria-label={`G07 ${title}`}>
      <figcaption className={chart.caption}>
        <h3 className={chart.title}>{title}</h3>
        {canPlot && (
          <div role="group" aria-label={`${title} 표시 방식`} className={chart.toggle}>
            <button
              className={chart.toggleButton}
              aria-pressed={!table}
              onClick={() => setTable(false)}
            >
              그래프로 보기
            </button>
            <button
              className={chart.toggleButton}
              aria-pressed={table}
              onClick={() => setTable(true)}
            >
              표로 보기
            </button>
          </div>
        )}
      </figcaption>
      {reason && <p>비교 미확인 · {explain(reason)}</p>}
      {canPlot && !table && (
        <div className={plot.plot}>
          {plotRows.map((row) => (
            <div className={plot.plotRow} key={row.label}>
              <span>{row.label}</span>
              <div className={plot.track} aria-hidden="true">
                <span
                  className={plot.fill}
                  style={{ width: `${(Number(row.value) / max) * 100}%` }}
                />
              </div>
              <strong>
                {amount(row.value)} {unit}
              </strong>
            </div>
          ))}
        </div>
      )}
      <ScreenTable label={`G07 ${title}`} headings={['기준', '값', '비교 범위']}>
        {rows.map((row) => (
          <tr key={row.label}>
            <th scope="row">{row.label}</th>
            <td>
              {amount(row.value)} {row.unit ?? unit}
            </td>
            <td>{row.note}</td>
          </tr>
        ))}
        {!rows.length && (
          <tr>
            <th scope="row">관측 자료</th>
            <td>미확인</td>
            <td>누락 자료를 0으로 채우지 않습니다.</td>
          </tr>
        )}
      </ScreenTable>
    </figure>
  )
}

export function DecisionFollowupComparison({ result }: { readonly result: Result }) {
  const zone = result.basis.period.timeZone
  const period = `${date(result.basis.period.start, zone)} ~ ${date(result.basis.period.end, zone)}`
  const original = result.originalPlan.cost
  return (
    <div className={styles.stack}>
      <ScreenNotice title="고정 관측의 실행 후 비교">
        비교 차이는 인과 효과나 실현 절감을 확정하지 않습니다. 확보한 작업 시간과 현금 감소, 재무
        확인은 별도로 판단합니다.
      </ScreenNotice>
      <p>
        {period} · {zone} · 모집단과 결과 정의의 일치 여부를 함께 확인합니다.
      </p>
      <details>
        <summary>비교 모집단의 고정 근거</summary>
        <p>모집단: {result.basis.populationId}</p>
        <p>관측 집단: {result.basis.cohortId}</p>
      </details>
      <p>비교 원가 기준: {costBases[result.basis.recognitionBasis]}</p>
      <p>
        실제 적용:{' '}
        {result.execution.coverage
          ? `${result.execution.coverage.appliedCount} / ${result.execution.coverage.targetCount}대상 · ${date(result.execution.coverage.actualAppliedAt, zone)}`
          : '적용 범위 미확인'}
      </p>
      {result.restrictionCodes.length > 0 && (
        <ul>
          {result.restrictionCodes.map((code) => (
            <li key={code}>{explain(code)}</li>
          ))}
        </ul>
      )}
      <MetricComparison
        title="비용 비교"
        unit={result.basis.currency}
        reason={result.cost.status === 'unknown' ? result.cost.reasonCode : undefined}
        rows={[
          ...(original
            ? [
                {
                  label: '원래 계획',
                  value: original.amount,
                  unit: original.currency,
                  note: `${date(result.originalPlan.period.start, zone)} ~ ${date(result.originalPlan.period.end, zone)} · ${costBases[original.recognitionBasis]} · ${original.complete ? '원래 범위 보존' : '일부 자료 · 전체 미확인'}`,
                },
              ]
            : []),
          ...(result.cost.status === 'calculated'
            ? [
                { label: '조정 기준', value: result.cost.planned, note: period },
                { label: '관측 비용', value: result.cost.actual, note: period },
              ]
            : []),
        ]}
      />
      {result.cost.status === 'calculated' && (
        <p>
          같은 범위의 비용 차이: {amount(result.cost.delta)} {result.cost.currency} ·{' '}
          {result.cost.wholeTca ? '전체 비용 범위' : '고정된 일부 비용 범위'}
        </p>
      )}
      <MetricComparison
        title="완료 결과 비교"
        unit={result.outcome.status === 'calculated' ? result.outcome.unit : '결과 단위 미확인'}
        reason={result.outcome.status === 'unknown' ? result.outcome.reasonCode : undefined}
        rows={
          result.outcome.status === 'calculated'
            ? [
                { label: '조정 기준', value: result.outcome.planned, note: period },
                { label: '관측 결과', value: result.outcome.actual, note: period },
              ]
            : []
        }
      />
      <MetricComparison
        title="사람 시간 비교"
        unit={
          result.labor.status === 'calculated'
            ? result.labor.unit === 'person_minute'
              ? '인·분'
              : '인·시간'
            : '시간 단위 미확인'
        }
        reason={result.labor.status === 'unknown' ? result.labor.reasonCode : undefined}
        rows={
          result.labor.status === 'calculated'
            ? [
                { label: '조정 기준', value: result.labor.baseline, note: period },
                { label: '관측 시간', value: result.labor.actual, note: period },
              ]
            : []
        }
      />
      <MetricComparison
        title="품질·서비스 기준 충족 비율"
        unit="비율 · 0~1"
        reason={result.quality.status === 'unknown' ? result.quality.reasonCode : undefined}
        rows={
          result.quality.status === 'calculated'
            ? [
                { label: '조정 기준', value: result.quality.planned, note: period },
                { label: '관측 비율', value: result.quality.actual, note: period },
              ]
            : []
        }
      />
      {result.quality.status === 'calculated' && (
        <p>
          {result.quality.denominator
            ? `고정 품질 분모: ${amount(result.quality.denominator)}건 · 예정 모집단 기준`
            : '이전 고정 비교에는 품질 분모가 저장되지 않았습니다. 비율에서 분모를 역산하지 않습니다.'}
        </p>
      )}
    </div>
  )
}

export function DecisionFollowupScreen({
  view,
  reviewHref,
  homeHref,
  onComparison,
}: {
  readonly view: DecisionFollowupView
  readonly reviewHref: string
  readonly homeHref: string
  readonly onComparison?: (id: string | undefined) => void
}) {
  const zone = view.caseRevision.period.timeZone,
    selected = view.comparisons.selected
  const labor = view.supplyChain ? view.supplyChain.result.labor : selected?.result.labor
  const redeployment = view.supplyChain
    ? view.supplyChain.result.redeployment
    : selected?.result.redeployment
  const valueRestriction = view.supplyChain && labor?.status === 'unknown' ? labor.reasonCode : null
  const valueAttributions = valueRestriction ? [] : view.valueAttributions
  return (
    <div className={`${styles.stack} ${hierarchy.workspace}`}>
      {view.supplyChain && <SupplyChainFollowupComparison view={view.supplyChain} />}
      <section className={hierarchy.summary} aria-label="현재 적용과 관측 상태">
        <h2>{view.caseRevision.purpose}</h2>
        <dl className={hierarchy.facts}>
          <div>
            <dt>선택 이유</dt>
            <dd>{view.selection.reason}</dd>
          </div>
          <div>
            <dt>적용 증거</dt>
            <dd>
              {view.executionPlans.some((plan) => plan.observations.length > 0)
                ? '증거 도착 · 상태는 아래에서 확인'
                : '적용 증거 대기'}
            </dd>
          </div>
          <div>
            <dt>계획·관측 비교</dt>
            <dd>{selected ? '고정 비교 있음 · 제한 확인 필요' : '고정 비교 대기'}</dd>
          </div>
          <div>
            <dt>투자 승인</dt>
            <dd>
              {view.investments.some(
                (item) => item.current.authorization && item.current.matchesAuthorizedEvaluation,
              )
                ? '같은 평가의 승인 기록 있음'
                : '같은 평가의 승인 기록 없음'}
            </dd>
          </div>
          <div>
            <dt>실행 담당·예정</dt>
            <dd>
              {view.executionPlans.length
                ? view.executionPlans
                    .map(
                      (plan) => `${plan.fields.ownerRole} · ${date(plan.fields.plannedEnd, zone)}`,
                    )
                    .join(' / ')
                : '실행 계획 대기'}
            </dd>
          </div>
        </dl>
        {view.currentRestrictions.length > 0 && (
          <div className={hierarchy.restrictions}>
            <h3>현재 판단을 막는 조건</h3>
            <ul>
              {view.currentRestrictions.map((code) => (
                <li key={code}>{explain(code)}</li>
              ))}
            </ul>
          </div>
        )}
        <p>승인 기록만으로 실제 적용이나 실현 성과를 완료로 표시하지 않습니다.</p>
        <ScreenLink href={reviewHref}>같은 결정의 검토 근거</ScreenLink>
      </section>
      <ScreenPanel title="선택·승인·적용·관측">
        <p>{view.caseRevision.purpose}</p>

        <ScreenTable label="결정 이후의 진행 단계" headings={['단계', '상태', '확인 범위']}>
          <tr>
            <th scope="row">선택</th>
            <td>{date(view.selection.recordedAt, zone)}</td>
            <td>{view.selection.reason}</td>
          </tr>
          <tr>
            <th scope="row">투자 승인</th>
            <td>
              {view.investments.some(
                (item) => item.current.authorization && item.current.matchesAuthorizedEvaluation,
              )
                ? '같은 평가의 승인 기록 있음'
                : '같은 평가의 승인 기록 없음'}
            </td>
            <td>실제 적용과 별도 기록입니다.</td>
          </tr>
          {view.executionPlans.map((plan) => (
            <tr key={plan.planId}>
              <th scope="row">실행·관측</th>
              <td>{states[plan.fields.state]}</td>
              <td>{plan.fields.targetDescription} · 관측 완료는 편익 달성을 뜻하지 않습니다.</td>
            </tr>
          ))}
        </ScreenTable>
        {!view.executionPlans.length && <p>실행 계획이 아직 없습니다.</p>}
        {view.executionPlans.map((plan) => (
          <section key={plan.planId} aria-label="고정 실행 계획">
            <h3>{plan.fields.targetDescription}</h3>
            <p>
              예정: {date(plan.fields.plannedStart, zone)} ~ {date(plan.fields.plannedEnd, zone)} ·
              담당 {plan.fields.ownerRole}
            </p>
            <p>유지 기준: {plan.fields.successCriteria.join(' · ')}</p>
            <p>중단 기준: {plan.fields.rollbackCriteria.join(' · ')}</p>
            <ScreenTable
              label="실제 적용·관측 증거"
              headings={['발생 시각', '증거 상태', '내용', '정정 관계']}
            >
              {plan.observations.map((item) => (
                <tr key={item.id}>
                  <th scope="row">{date(item.occurredAt, zone)}</th>
                  <td>{outcomes[item.outcome]}</td>
                  <td>{item.description}</td>
                  <td>{item.correctsObservationRevisionId ? '이전 증거의 정정' : '최초 기록'}</td>
                </tr>
              ))}
              {!plan.observations.length && (
                <tr>
                  <th scope="row">적용 증거</th>
                  <td>미도착</td>
                  <td colSpan={2}>예정일만으로 실제 적용을 확정하지 않습니다.</td>
                </tr>
              )}
            </ScreenTable>
          </section>
        ))}
      </ScreenPanel>
      <ScreenPanel title="같은 범위의 계획과 관측 비교">
        <div className={`${editor.stack} ${styles.form}`}>
          <label>
            고정 비교 자료
            <select
              value={selected?.id ?? ''}
              disabled={!onComparison}
              onChange={(event) => onComparison?.(event.target.value || undefined)}
            >
              <option value="">비교 자료 선택 전 · 미확인</option>
              {view.comparisons.candidates.map((item) => (
                <option value={item.id} key={item.id}>
                  {date(item.createdAt, zone)} · {item.payloadHash.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {view.currentRestrictions.length > 0 && (
          <ScreenNotice title="현재 비교 제한">
            <p>아래 수치는 저장 당시의 비교입니다. 현재 상태에는 다음 제한이 있습니다.</p>
            <ul>
              {view.currentRestrictions.map((code) => (
                <li key={code}>{explain(code)}</li>
              ))}
            </ul>
          </ScreenNotice>
        )}
        {selected ? (
          <>
            {view.usagePlanBasis && (
              <ScreenNotice title="조정 기준의 사용료 계획">
                <p>
                  월 API 사용료 계획 {amount(view.usagePlanBasis.monthlyAmount)}{' '}
                  {view.usagePlanBasis.currency}를 같은 기간·적용 범위에 맞췄습니다. 사용료만
                  비교하는 부분 계획이며 전체 비용이나 실현 절감을 뜻하지 않습니다.
                </p>
                <p>
                  계획 선언: {date(view.usagePlanBasis.declaredAt, zone)} · 이 선택에 채택:{' '}
                  {date(view.usagePlanBasis.adoptedAt, zone)}
                </p>
                <details>
                  <summary>계획의 고정 근거</summary>
                  <p>
                    {view.usagePlanBasis.sourceEvidenceRevisionId} ·{' '}
                    {view.usagePlanBasis.sourceEvidenceHash}
                  </p>
                </details>
              </ScreenNotice>
            )}
            <DecisionFollowupComparison
              result={
                view.supplyChain
                  ? { ...selected.result, labor: view.supplyChain.result.labor }
                  : selected.result
              }
            />
            <details>
              <summary>같은 비교의 고정 원천</summary>
              <p>
                {selected.id} · {selected.payloadHash}
              </p>
              {selected.sourcePins.map((pin) => (
                <p key={`${pin.kind}:${pin.id}`}>
                  {pin.kind} · {pin.id} · {pin.payloadHash}
                </p>
              ))}
            </details>
          </>
        ) : (
          <p>
            실행 시스템과 관측 자료에서 저장된 비교를 선택합니다. 아직 도착하지 않은 자료는 미확인
            상태로 남습니다.
          </p>
        )}
      </ScreenPanel>
      <ScreenPanel title="운영 변화와 가치 확인">
        <p>확보한 작업 시간과 재배치, 잠재 가치, 현금 감소, 재무 확인을 각각 판단합니다.</p>
        <p>
          {labor?.status === 'calculated'
            ? `같은 범위의 작업 시간 감소: ${amount(labor.saved)} ${labor.unit === 'person_minute' ? '인·분' : '인·시간'} · 현금 감소로 환산하지 않습니다.`
            : '확보한 작업 시간 미확인 · 같은 범위의 기준과 관측 자료가 필요합니다.'}
        </p>
        <DecisionFollowupRedeployment result={redeployment} />
        {view.syntheticDependency && (
          <ScreenNotice title="가치 검토 범위">
            실현 현금과 재무 확정으로 계산하지 않습니다.
          </ScreenNotice>
        )}
        {valueRestriction ? (
          <p>
            가치 금액 미확인 · {explain(valueRestriction)} 과거 작업 시간과 가치 금액에서 현재
            편익을 역산하지 않습니다.
          </p>
        ) : !valueAttributions.length ? (
          <p>이 비교에 고정한 가치 검토가 없습니다. 미확인 금액은 0으로 표시하지 않습니다.</p>
        ) : (
          <>
            <ScreenTable
              label="고정 가치 귀속과 현재 검토"
              headings={['가치 구분', '고정 금액', '고정 당시 검토', '현재 검토', '중복 처리']}
            >
              {valueAttributions.map(({ document, claim, currentClaim }) => (
                <tr key={document.id}>
                  <th scope="row">{valueKinds[claim.kind]}</th>
                  <td>
                    {amount(claim.amount)} {claim.currency}
                  </td>
                  <td>{valueStates[claim.state]}</td>
                  <td>{currentClaim ? valueStates[currentClaim.state] : '미확인'}</td>
                  <td>{document.resolution === 'representative' ? '대표 귀속' : '집계 제외'}</td>
                </tr>
              ))}
            </ScreenTable>
            {valueAttributions.map(({ document, claim, currentRestrictions }) => (
              <details key={document.id}>
                <summary>{valueKinds[claim.kind]}의 고정 근거와 현재 제한</summary>
                <p>
                  {date(claim.period.start, zone)} ~ {date(claim.period.end, zone)} ·{' '}
                  {costBases[claim.recognitionBasis]}
                </p>
                <p>
                  고정 검토: {claim.id} · {claim.payloadHash}
                </p>
                <p>
                  귀속 기록: {document.id} · {document.payloadHash}
                </p>
                {currentRestrictions.length > 0 && (
                  <ul>
                    {currentRestrictions.map((code) => (
                      <li key={code}>{explain(code)}</li>
                    ))}
                  </ul>
                )}
              </details>
            ))}
          </>
        )}
      </ScreenPanel>
      <ScreenPanel title="유지·확대·축소를 위한 후속 검토">
        {!view.followup.items.length && (
          <p>
            {view.followup.complete
              ? '현재 접근 가능한 후속 검토가 없습니다.'
              : '후속 검토의 전체 범위를 확인하지 못했습니다.'}
          </p>
        )}
        {view.followup.items.map((item) => (
          <p key={item.workItemId}>
            {item.title} · {item.reason}
          </p>
        ))}
        <ScreenLink href={homeHref}>후속 검토와 담당 업무 확인</ScreenLink>
        <p>조건 도달은 검토를 시작할 근거입니다. 이전 선택·투자 승인·실적을 바꾸지 않습니다.</p>
      </ScreenPanel>
    </div>
  )
}
