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
import editor from './enterprise-editor.module.css'
import hierarchy from './decision-hierarchy.module.css'
import { explainDecisionFollowupReason } from './decision-followup-reasons'
import {
  supplyChainCoverageLabels,
  supplyChainCostBasisLabels,
  supplyChainEligibilityLabels,
  supplyChainConditionLabels,
  supplyChainStateLabels,
  supplyChainConstraintLabels,
  supplyChainConstraintStateLabels,
  supplyChainResultUnitLabels,
  supplyChainJointExplanation,
} from './supply-chain-display-labels'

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
  const classes = new Map(
    row.paymentClassification.events.map((event) => [
      `${event.contractRevisionId.toLowerCase()}:${event.cashEventId}`,
      event,
    ]),
  )
  const classification = (key: string) => {
    const value = classes.get(key)
    return value
      ? `${{ initial: '초기', ongoing: '운영 중', unknown: '단계 미확인' }[value.phase]} · ${{ capital: '자본', operating: '운영', unknown: '성격 미확인' }[value.nature]}`
      : '지출 분류 범위 밖'
  }
  const events = row.contracts
    .flatMap((contract) =>
      contract.paymentEvents.map((event) => ({
        ...event,
        key: `${contract.id.toLowerCase()}:${event.id}`,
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
          headings={['지급일', '계약', '금액', '기록 상태', '지급 분류', '근거']}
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
              <td>{classification(event.key)}</td>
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
                <br />
                {classification(event.key)}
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
  onPaymentClassification,
}: {
  readonly view: DecisionReviewView
  readonly workspaceHref: string
  readonly onPaymentClassification?: (id: string | undefined) => void
}) {
  const name = (id: string) =>
    view.alternatives.find((alternative) => alternative.id === id)?.name ?? '고정 대안'
  return (
    <div className={`${shared.stack} ${hierarchy.workspace}`}>
      <section className={hierarchy.summary} aria-label="이번 결정의 대상과 조건">
        <h2>{view.caseRevision.purpose}</h2>
        <p>
          {date(view.caseRevision.period.start, view.caseRevision.period.timeZone)} ~{' '}
          {date(view.caseRevision.period.end, view.caseRevision.period.timeZone)} ·{' '}
          {view.caseRevision.currency}
        </p>
        <dl className={hierarchy.facts}>
          <div>
            <dt>현재 선택</dt>
            <dd>
              {view.currentDecision
                ? `${{ select: '선택 기록', defer: '보류', reject: '기각' }[view.currentDecision.selectionType]} · ${view.currentDecisionMatchesEvaluation ? '같은 평가' : '다른 평가'}`
                : '선택 기록 없음'}
            </dd>
          </div>
          <div>
            <dt>선택 대안</dt>
            <dd>
              {view.currentDecision?.selectedAlternativeRevisionId
                ? name(view.currentDecision.selectedAlternativeRevisionId)
                : '선택 대안 없음'}
            </dd>
          </div>
          <div>
            <dt>선택 이유</dt>
            <dd>{view.currentDecision?.reason ?? '아직 기록되지 않았습니다.'}</dd>
          </div>
          <div>
            <dt>자료 범위</dt>
            <dd>{view.syntheticDependency ? '예시 입력 포함' : '저장된 고정 자료'}</dd>
          </div>
        </dl>
        {view.currentDecision && view.currentDecision.conditions.length > 0 && (
          <ul>
            {view.currentDecision.conditions.map((condition, index) => (
              <li key={index}>{condition}</li>
            ))}
          </ul>
        )}
        <p>선택 기록과 투자 한도 승인, 예산 배정 예약·연결·해제, 실제 적용은 별개입니다.</p>
        {view.workspace && <ScreenLink href={workspaceHref}>같은 평가의 비용·품질 근거</ScreenLink>}
      </section>
      <ScreenPanel title="결정 전에 확인할 정보">
        <p>
          {date(view.caseRevision.period.start, view.caseRevision.period.timeZone)} ~{' '}
          {date(view.caseRevision.period.end, view.caseRevision.period.timeZone)} ·{' '}
          {view.caseRevision.currency} · {view.caseRevision.period.timeZone}
        </p>
        <ScreenNotice title="저장된 고정 평가">
          검토 자료를 고정한 상태입니다. 지급 가정과 추정 비용은 실제 지급이나 실현 성과가 아닙니다.
        </ScreenNotice>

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
        {view.supplyChain && (
          <>
            <p>{supplyChainJointExplanation}</p>
            <ScreenTable
              label="공급망 고정 대안과 원가 근거"
              headings={[
                '대안',
                '고정 비용 원값',
                '비용 범위·기준',
                '품질·필수 조건',
                '미확인 근거',
              ]}
            >
              {view.supplyChain.rows.map((row) => (
                <tr key={row.alternativeRevisionId}>
                  <th scope="row">{row.name}</th>
                  <td>
                    <CostValueCell cost={row.cost} />
                  </td>
                  <td>
                    {supplyChainCoverageLabels[row.costCoverage]} ·{' '}
                    {supplyChainCostBasisLabels[view.supplyChain!.context.costBasis]}
                    <br />
                    전체 TCA 근거 미확인
                  </td>
                  <td>
                    {supplyChainEligibilityLabels[row.eligibility]}
                    <ul>
                      {row.checks.map((check, index) => (
                        <li key={`${check.condition}:${index}`}>
                          {supplyChainConditionLabels[check.condition]}:{' '}
                          {supplyChainStateLabels[check.state]}
                        </li>
                      ))}
                    </ul>
                    <ul>
                      {row.requiredConstraints.map((check) => (
                        <li key={check.constraintId}>
                          {check.required ? '필수 ' : '참고 '}
                          {supplyChainConstraintLabels[check.kind]}:{' '}
                          {supplyChainConstraintStateLabels[check.status]}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td>
                    {row.missingEvidence.length
                      ? row.missingEvidence.map(explainDecisionFollowupReason).join(' · ')
                      : '고정 범위 내 누락 없음'}
                    <br />
                    평가 {row.counts?.evaluated ?? '미확인'} · 직접 관측한 공동 충족{' '}
                    {row.counts?.jointPassed ?? '미확인'} · 누락 {row.counts?.missing ?? '미확인'}
                    <br />
                    {row.resultBinding
                      ? supplyChainResultUnitLabels[row.resultBinding.unit]
                      : '단위 미확인'}
                  </td>
                </tr>
              ))}
            </ScreenTable>
            <p>
              등록 원가와 업무 표본의 원값입니다. 전체 TCA 승인 금액이나 실제 적용·성과로 자동
              해석하지 않습니다.
            </p>
          </>
        )}
        <p>
          {view.currentDecision
            ? `조회 시점의 기록: ${{ select: '선택', defer: '보류', reject: '기각' }[view.currentDecision.selectionType]} · ${view.currentDecisionMatchesEvaluation ? '같은 평가' : '다른 평가'}`
            : '아직 선택·보류·기각 기록이 없습니다.'}
        </p>
        {view.currentDecision && (
          <>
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
        {view.supplyChain &&
          (view.supplyChain.contractCash ? (
            <ScreenTable
              label="고정 공급망의 미래 현금과 기간 원가"
              headings={['기준', '고정 원값']}
            >
              <tr>
                <th scope="row">전환 미래 현금</th>
                <td>
                  <CostValueCell cost={view.supplyChain.contractCash.futureCash.change} />
                </td>
              </tr>
              <tr>
                <th scope="row">기간 원가 변화</th>
                <td>
                  {view.supplyChain.contractCash.allocatedPeriodCostChange ? (
                    <CostValueCell cost={view.supplyChain.contractCash.allocatedPeriodCostChange} />
                  ) : (
                    '기간 원가 변화 미확인'
                  )}
                </td>
              </tr>
              {Object.entries(view.supplyChain.contractCash.paymentSubsets).map(([key, cost]) => (
                <tr key={key}>
                  <th scope="row">{key} 지급 부분집합</th>
                  <td>
                    <CostValueCell cost={cost} />
                  </td>
                </tr>
              ))}
            </ScreenTable>
          ) : (
            <p>
              고정된 공급망 현금 근거가 없습니다. 기간 원가를 현금 지급액으로 환산하지 않습니다.
            </p>
          ))}
        <div className={`${editor.stack} ${shared.form}`}>
          <label>
            고정 지급 분류
            <select
              value={view.g06.paymentClassifications.selected?.id ?? ''}
              disabled={!onPaymentClassification}
              onChange={(event) => onPaymentClassification?.(event.target.value || undefined)}
            >
              <option value="">분류 선택 전 · 미확인</option>
              {view.g06.paymentClassifications.candidates.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.title} · {date(candidate.createdAt, view.caseRevision.period.timeZone)}{' '}
                  · {candidate.lineCount}건 · {candidate.payloadHash.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!view.g06.paymentClassifications.candidates.length && (
          <p>이 평가에 고정된 지급 분류가 아직 없습니다.</p>
        )}
        <p>
          시스템에서 받은 분류를 명시적으로 선택합니다. 초기 단계와 자본 성격은 겹칠 수 있으며 두
          금액을 더하지 않습니다.
        </p>
        {view.g06.paymentClassifications.selected && (
          <details>
            <summary>선택한 지급 분류 근거</summary>
            <p>
              {view.g06.paymentClassifications.selected.id} ·{' '}
              {view.g06.paymentClassifications.selected.payloadHash}
            </p>
            <p>같은 고정 평가의 지급 분류 자료입니다. 실제 지급이나 자산 인식의 증거가 아닙니다.</p>
            <ScreenTable
              label="고정 지급 분류의 원천"
              headings={['계약·지급 사건', '단계', '성격', '분류 이유', '고정 원천']}
            >
              {view.g06.paymentClassifications.selected.lines.map((line) => (
                <tr key={`${line.contractRevisionId}:${line.cashEventId}`}>
                  <th scope="row">
                    {view.g06.alternatives
                      .flatMap((item) => item.contracts)
                      .find((item) => item.id === line.contractRevisionId)?.name ??
                      '고정 계약'}{' '}
                    · {line.cashEventId}
                  </th>
                  <td>{{ initial: '초기', ongoing: '운영 중', unknown: '미확인' }[line.phase]}</td>
                  <td>{{ capital: '자본', operating: '운영', unknown: '미확인' }[line.nature]}</td>
                  <td>{line.reason}</td>
                  <td>
                    {line.evidence.map((ref, index) => (
                      <p key={index}>
                        {ref.dataType} · {ref.revisionId}
                      </p>
                    ))}
                  </td>
                </tr>
              ))}
            </ScreenTable>
          </details>
        )}
        {view.g06.alternatives.map((row) => (
          <section
            key={row.alternativeRevisionId}
            aria-label={`${name(row.alternativeRevisionId)} 현금 근거`}
          >
            <h3>{name(row.alternativeRevisionId)}</h3>
            <ScreenTable
              label={`${name(row.alternativeRevisionId)} 지급 분류`}
              headings={['평가기간 내 분류', '고정 지급액', '미분류 지급 사건']}
            >
              <tr>
                <th scope="row">초기 지급</th>
                <td>
                  <CostValueCell
                    cost={row.paymentClassification.initialExpenditure}
                    reasonLabel="초기 지급 분류에 필요한 자료가 부족합니다."
                  />
                </td>
                <td>
                  {row.paymentClassification.events.length
                    ? `${row.paymentClassification.missingPhaseEventRefs.length}건`
                    : '지급 자료 미확인'}
                </td>
              </tr>
              <tr>
                <th scope="row">자본 지급</th>
                <td>
                  <CostValueCell
                    cost={row.paymentClassification.capitalExpenditure}
                    reasonLabel="자본 지급 분류에 필요한 자료가 부족합니다."
                  />
                </td>
                <td>
                  {row.paymentClassification.events.length
                    ? `${row.paymentClassification.missingNatureEventRefs.length}건`
                    : '지급 자료 미확인'}
                </td>
              </tr>
            </ScreenTable>
            {row.contracts.some((contract) => contract.paymentEvents.length > 0) && (
              <CashEvents
                name={name(row.alternativeRevisionId)}
                row={row}
                timeZone={view.caseRevision.period.timeZone}
              />
            )}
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
        <p>
          투자 조합을 선택하면 현재 권한에 맞는 선택·한도 승인·예산 배정 명령을 확인할 수 있습니다.
        </p>
      </ScreenPanel>
    </div>
  )
}
