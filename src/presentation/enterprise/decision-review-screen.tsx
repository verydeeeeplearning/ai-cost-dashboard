'use client'

import { useState } from 'react'
import type { DecisionReviewView } from '@/application/enterprise/dtos/decision-review'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import {
  ScreenLink,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
  formatScreenAmount,
} from './screen-primitives'
import chart from '@/presentation/components/period-cost-chart.module.css'
import plot from './decision-portfolio-screen.module.css'
import shared from './screens.module.css'

const money = (value: { amount: string; currency: string }) =>
  `${formatScreenAmount(value.amount)} ${value.currency}`
const asCost = (
  value: { amount: string; currency: string } | EnterpriseCostValueDto,
): EnterpriseCostValueDto => ('status' in value ? value : { status: 'calculated', value })
const date = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat('ko-KR', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))

function CashEvents({
  name,
  row,
  timeZone,
}: {
  readonly name: string
  readonly row: DecisionReviewView['g06']['alternatives'][number]
  readonly timeZone: string
}) {
  const [table, setTable] = useState(false)
  const events = row.contracts
    .flatMap((contract) =>
      contract.paymentEvents.map((event) => ({
        ...event,
        key: `${contract.id}:${event.id}`,
        contractName: contract.name,
      })),
    )
    .toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.key.localeCompare(b.key))
  // shortcut: 고정 원문은 그대로 표시하고 유한한 값만 막대 길이에 씁니다. 정밀 좌표가 필요하면 서버에서 제공합니다.
  const sizes = events
    .map((event) => Number(event.amount.amount))
    .map((value) => (Number.isFinite(value) ? Math.abs(value) : null))
  const max = Math.max(1, ...sizes.filter((n): n is number => n !== null))
  const mixedCurrencies = new Set(events.map((event) => event.amount.currency)).size > 1
  const label = `G06 고정 지급 일정 · ${name}`
  return (
    <figure className={chart.figure} aria-label={label}>
      <figcaption className={chart.caption}>
        <h3 className={chart.title}>{label}</h3>
        <span className={chart.toggle} role="group" aria-label={`${name} 지급 일정 표시 방식`}>
          {[false, true].map((mode) => (
            <button
              key={String(mode)}
              type="button"
              className={chart.toggleButton}
              disabled={!mode && mixedCurrencies}
              aria-pressed={mode === (table || mixedCurrencies)}
              onClick={() => setTable(mode)}
            >
              {mode ? '표로 보기' : '그래프로 보기'}
            </button>
          ))}
        </span>
      </figcaption>
      <p>
        고정 계약의 사건별 일정 · {timeZone}. 음수는 유출, 양수는 유입입니다. 막대는 금액의 크기를
        나타냅니다.
      </p>
      {mixedCurrencies && (
        <p>통화가 다른 지급 사건은 금액 크기를 비교하지 않고 원문 표로 표시합니다.</p>
      )}
      {!events.length ? (
        <p>고정 지급 일정이 없습니다. 연간 비용을 월별 현금으로 나누지 않습니다.</p>
      ) : table || mixedCurrencies ? (
        <ScreenTable
          label={`${name} 지급 사건`}
          headings={['지급일', '계약', '금액', '기록 상태', '근거']}
        >
          {events.map((event) => (
            <tr key={event.key}>
              <th scope="row">{date(event.at, timeZone)}</th>
              <td>{event.contractName}</td>
              <td>{money(event.amount)}</td>
              <td>
                {event.paymentStatus === 'paid' ? '지급 기록' : '지급 예정'} ·{' '}
                {event.confidence === 'hypothesis' ? '가정' : '확인'}
              </td>
              <td>
                <details>
                  <summary>고정 근거</summary>
                  <p>{event.originRevision.revisionId}</p>
                  {event.evidence.map((ref, index) => (
                    <p key={index}>
                      {ref.dataType} · {ref.revisionId}
                    </p>
                  ))}
                </details>
              </td>
            </tr>
          ))}
        </ScreenTable>
      ) : (
        <div className={plot.plot}>
          {events.map((event, index) => (
            <div className={plot.plotRow} key={event.key}>
              <span>
                {date(event.at, timeZone)}
                <br />
                {event.contractName}
                <br />
                {event.paymentStatus === 'paid' ? '지급 기록' : '지급 예정'} ·{' '}
                {event.confidence === 'hypothesis' ? '가정' : '확인'}
              </span>
              <div className={plot.track} aria-hidden="true">
                {sizes[index] !== null && (
                  <span
                    className={event.confidence === 'hypothesis' ? plot.partial : plot.fill}
                    style={{ width: `${(sizes[index]! / max) * 100}%` }}
                  />
                )}
              </div>
              <strong>{money(event.amount)}</strong>
            </div>
          ))}
        </div>
      )}
    </figure>
  )
}

export function DecisionReviewScreen({
  view,
  workspaceHref,
}: {
  readonly view: DecisionReviewView
  readonly workspaceHref: string
}) {
  const name = (id: string) =>
    view.alternatives.find((alternative) => alternative.id === id)?.name ?? '고정 대안'
  return (
    <div className={shared.stack}>
      <ScreenPanel title="결정 전에 확인할 정보">
        <p>{view.caseRevision.purpose}</p>
        <p>
          {date(view.caseRevision.period.start, view.caseRevision.period.timeZone)} ~{' '}
          {date(view.caseRevision.period.end, view.caseRevision.period.timeZone)} ·{' '}
          {view.caseRevision.currency} · {view.caseRevision.period.timeZone}
        </p>
        <ScreenNotice
          title={view.syntheticDependency ? '합성 자료를 포함한 고정 평가' : '저장된 고정 평가'}
        >
          검토·선택, 투자 승인, 예산 배정, 실제 적용은 각각 별도 기록입니다. 지급 가정과 추정 비용은
          실현 성과가 아닙니다.
        </ScreenNotice>
        {view.workspace && <ScreenLink href={workspaceHref}>같은 평가의 비용·품질 근거</ScreenLink>}
        {view.workspace && (
          <ScreenTable
            label="고정 대안과 비용 범위"
            headings={['대안', '검토 비용', '전체 비용 범위', '미확인 항목']}
          >
            {view.workspace.table.map((row) => (
              <tr key={row.alternativeRevisionId}>
                <th scope="row">{name(row.alternativeRevisionId)}</th>
                <td>
                  <CostValueCell cost={row.cost} />
                </td>
                <td>
                  {row.coverage === 'full_tca' && !row.modelCostOrigin
                    ? '전체 비용 범위'
                    : '부분 비용 · 전체 미확인'}
                </td>
                <td>
                  {row.cost.status === 'unknown'
                    ? row.cost.missingFields.length
                      ? `추가 비용 근거 ${row.cost.missingFields.length}항목`
                      : '전체 비용 미확인'
                    : '고정 비용 범위의 누락 없음'}
                </td>
              </tr>
            ))}
          </ScreenTable>
        )}
        <p>
          {view.currentDecision
            ? `조회 시점의 기록: ${{ select: '선택', defer: '보류', reject: '기각' }[view.currentDecision.selectionType]} · ${view.currentDecisionMatchesEvaluation ? '같은 평가' : '다른 평가'}`
            : '아직 선택·보류·기각 기록이 없습니다.'}
        </p>
        {view.currentDecision && (
          <>
            <p>{view.currentDecision.reason}</p>
            {view.currentDecision.conditions.length > 0 && (
              <ul>
                {view.currentDecision.conditions.map((condition, index) => (
                  <li key={index}>{condition}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </ScreenPanel>
      <ScreenPanel title="현금 지출과 기간 원가">
        <p>초기 지출: 미확인</p>
        <p>자본 지출 일정: 미확인</p>
        <p>
          고정된 초기·자본 지급 분류가 필요합니다. 비용 원장의 자본 비용을 지급 일정으로 바꾸지
          않습니다.
        </p>
        {view.g06.alternatives.map((row) => (
          <section
            key={row.alternativeRevisionId}
            aria-label={`${name(row.alternativeRevisionId)} 현금 근거`}
          >
            <CashEvents
              name={name(row.alternativeRevisionId)}
              row={row}
              timeZone={view.caseRevision.period.timeZone}
            />
            {row.timeline ? (
              <>
                <p>
                  비교 기준일: {date(row.timeline.asOf, view.caseRevision.period.timeZone)} ·
                  기지급·잔여 의무·중복 운영을 구분합니다.
                </p>
                <ScreenTable
                  label={`${name(row.alternativeRevisionId)} 유지·전환 비교`}
                  headings={['기준', '유지', '전환', '증분']}
                >
                  <tr>
                    <th scope="row">잔여 현금 지출</th>
                    <td>
                      <CostValueCell cost={asCost(row.timeline.cash.keepOutflow)} />
                    </td>
                    <td>
                      <CostValueCell cost={asCost(row.timeline.cash.switchOutflow)} />
                    </td>
                    <td>
                      <CostValueCell cost={row.timeline.incrementalOutflow} signed />
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">잔여 기간 원가</th>
                    <td>
                      <CostValueCell cost={row.timeline.periodCosts.keep} />
                    </td>
                    <td>
                      <CostValueCell cost={row.timeline.periodCosts.change} />
                    </td>
                    <td>
                      <CostValueCell cost={row.timeline.periodCosts.incremental} signed />
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">기준일 이전 기지급</th>
                    <td>{money(row.timeline.sunk.keep)}</td>
                    <td>{money(row.timeline.sunk.change)}</td>
                    <td>비용·잔여 현금과 합산하지 않음</td>
                  </tr>
                  <tr>
                    <th scope="row">전체 계약의 미지급 의무 · 확인</th>
                    <td>{money(row.timeline.keepObligations.confirmed)}</td>
                    <td>{money(row.timeline.changeObligations.confirmed)}</td>
                    <td>지급 일정과 중복 합산하지 않음</td>
                  </tr>
                  <tr>
                    <th scope="row">전체 계약의 미지급 의무 · 가정</th>
                    <td>{money(row.timeline.keepObligations.hypothetical)}</td>
                    <td>{money(row.timeline.changeObligations.hypothetical)}</td>
                    <td>확정 의무로 표시하지 않음</td>
                  </tr>
                </ScreenTable>
                <p>
                  고정 계약 기간의 중복: {formatScreenAmount(row.timeline.overlap.hours)}시간 · 실제
                  동시 운영 실측이 아닙니다.
                </p>
              </>
            ) : (
              <p>유지·전환을 비교할 고정 계약 일정이 부족합니다. 전체 현금 지출은 미확인입니다.</p>
            )}
          </section>
        ))}
        <p>
          선납 지급과 기간 원가를 더하지 않습니다. 계약 일정은 해당 계약의 범위이며 전체 TCA나 승인
          한도를 뜻하지 않습니다.
        </p>
      </ScreenPanel>
      <ScreenPanel title="연결된 투자 선택·승인·예산">
        {!view.relatedInvestments.length && (
          <p>이 고정 평가를 포함하는 저장된 투자 조합이 없습니다.</p>
        )}
        {view.relatedInvestments.map((investment) => (
          <section key={`${investment.portfolio.identity.id}:${investment.evaluation?.id}`}>
            <h3>{investment.portfolio.revision.name}</h3>
            <p>
              선택:{' '}
              {investment.current.decision
                ? investment.current.matchesSelectedEvaluation
                  ? '같은 고정 평가의 기록 있음'
                  : '다른 평가의 기록 있음'
                : '기록 없음'}
            </p>
            <p>
              승인:{' '}
              {investment.current.authorization
                ? investment.current.matchesAuthorizedEvaluation
                  ? '같은 고정 평가의 기록 있음'
                  : '다른 평가의 기록 있음'
                : '기록 없음'}
            </p>
            <p>
              예산 연결:{' '}
              {investment.current.budget
                ? `${investment.current.budget.links.length}건 · 상세에서 유효 상태 확인`
                : '기록 없음'}
            </p>
            {investment.evaluation && (
              <ScreenLink
                href={`/enterprise/${view.organizationId}/portfolios/${investment.portfolio.identity.id}/decision?${new URLSearchParams({ dataMode: view.dataMode, evaluationId: investment.evaluation.id, fingerprint: investment.evaluation.document.fingerprint })}`}
              >
                고정 투자 조합과 승인·예산 근거
              </ScreenLink>
            )}
          </section>
        ))}
        <p>이 화면에서 승인·예산 배정을 실행하는 기능은 아직 연결되지 않았습니다.</p>
      </ScreenPanel>
    </div>
  )
}
