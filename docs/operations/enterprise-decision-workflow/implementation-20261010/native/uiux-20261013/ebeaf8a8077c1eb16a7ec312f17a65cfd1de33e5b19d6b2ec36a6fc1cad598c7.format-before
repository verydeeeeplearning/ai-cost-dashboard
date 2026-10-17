'use client'

import { useRef, useState } from 'react'
import type {
  DecisionPortfolioView,
  DecisionPortfolioEvaluationView,
} from '@/application/enterprise/dtos/decision-portfolio'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import { PageHeader } from '@/presentation/components/page-header'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import { SideDrawer } from '@/presentation/components/side-drawer'
import {
  ScreenAction,
  ScreenLink,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
  formatScreenAmount,
} from './screen-primitives'
import chart from '@/presentation/components/period-cost-chart.module.css'
import styles from './decision-portfolio-screen.module.css'
import acp from './acp-decision-review.module.css'
import { stableEvaluationReference } from './portfolio-choice-draft'

export interface DecisionPortfolioScreenProps {
  readonly dto: DecisionPortfolioView
  readonly busy: boolean
  readonly onSelect: (id: string) => void
  readonly onCompare: (id: string) => void
  readonly onRefresh: () => void
  readonly onNext?: () => void
  readonly onCheckAccess: () => Promise<void>
}
function evaluationLabel(
  item: {
    readonly id: string
    readonly createdAt: string
    readonly display: DecisionPortfolioEvaluationView['display']
  },
  ids: readonly string[],
) {
  return `${item.display.portfolioName} · ${item.display.period.start} ~ ${item.display.period.end} · ${item.display.period.timeZone} · 종료 제외 · 저장 ${item.createdAt} · 개정 ${item.display.portfolioRevisionNo} · 평가 ${stableEvaluationReference(item.id, ids)}`
}
function choiceLabel(choice: DecisionPortfolioEvaluationView['choices'][number], index: number) {
  return `${choice.display.caseName} · ${choice.display.alternativeName} (후보 ${index + 1})`
}
const basisNames: Readonly<Record<string, string>> = {
  cash: '현금 지출',
  period_cost: '기간 원가',
  commitment: '잔여 의무',
  incremental: '증분 비용',
  allocated: '배부 비용',
  avoidable: '회피 가능 비용',
}
const statuses: Readonly<Record<string, string>> = {
  feasible: '조건 충족',
  violated: '조건 위반',
  unknown: '미확인',
  selected: '선택',
  deferred: '보류',
  validation_requested: '검증 요청',
}
const reasons: Readonly<Record<string, string>> = {
  COST_BOUNDARY_UNCONFIRMED: '대안의 비용 범위와 누락된 비용 항목을 확인해야 합니다.',
  COST_UNCONFIRMED: '한도와 비교할 비용을 확인해야 합니다.',
  QUALITY_REQUIREMENT_UNCONFIRMED: '대안의 품질 측정값과 요구 기준을 확인해야 합니다.',
  QUALITY_UNCONFIRMED: '품질 측정값과 최소 기준을 확인해야 합니다.',
  LIMIT_UNCONFIRMED: '적용할 금액 한도를 확인해야 합니다.',
  LABOR_LIMIT_OR_PERIOD_UNCONFIRMED: '역할별 공수 한도와 적용 기간을 확인해야 합니다.',
  RESOURCE_CAPACITY_UNCONFIRMED: '자원의 용량과 같은 범위의 사용량을 확인해야 합니다.',
  REQUIRED_CHOICE_MISSING: '반드시 포함해야 하는 대안을 선택해야 합니다.',
  START_OUTSIDE_REVIEW_PERIOD: '대안의 시작일이 조합 검토 기간을 벗어났습니다.',
  START_RECALCULATION_REQUIRED: '변경한 시작일을 반영한 비용 계산이 필요합니다.',
  DEPENDENCY_NOT_SELECTED: '먼저 필요한 대안을 함께 선택해야 합니다.',
  DEPENDENCY_READY_TIME_UNCONFIRMED: '선행 대안의 준비 완료 시점을 확인해야 합니다.',
  DEPENDENCY_NOT_READY: '선행 대안이 준비된 뒤 시작하도록 일정을 확인해야 합니다.',
  COMPARISON_PERIOD_MISMATCH: '기간 또는 시간대가 달라 직접 비교할 수 없습니다.',
  COMPARISON_CURRENCY_MISMATCH: '통화가 달라 직접 비교할 수 없습니다.',
  COMPARISON_COST_SCOPE_MISMATCH: '비용에 포함한 범위가 달라 직접 비교할 수 없습니다.',
  COMPARISON_COST_SCOPE_UNCONFIRMED: '비용 범위가 확정되지 않아 직접 비교할 수 없습니다.',
}
function constraintLabel(
  evaluation: DecisionPortfolioEvaluationView,
  id: string,
  reason: string | null,
) {
  const fixed = evaluation.document.result.inputManifest.constraints.find((row) => row.id === id)
  if (fixed) {
    if (fixed.kind === 'capacity') {
      const resource = evaluation.g09.resources.find(
        (row) => row.revision.id === fixed.poolRevisionId,
      )
      return resource ? `${resource.revision.name} 용량` : '공유 자원 용량'
    }
    return (
      {
        cash: '현금 한도',
        period_cost: '기간 원가 한도',
        commitment: '잔여 의무 한도',
        human_minutes: '역할 공수 한도',
        quality: '품질 기준',
      } as const
    )[fixed.kind]
  }
  const index = evaluation.choices.findIndex((choice) => choice.id === id)
  if (index < 0) return '고정 제약 조건'
  const condition =
    reason === 'COST_BOUNDARY_UNCONFIRMED' || reason === 'COST_UNCONFIRMED'
      ? '비용 범위'
      : reason === 'QUALITY_REQUIREMENT_UNCONFIRMED'
        ? '품질 기준'
        : '포함·시작 조건'
  return `${evaluation.choices[index]!.selected ? '선택 대안' : '대안'} ${index + 1}의 ${condition}`
}
const money = (value: { amount: string; currency: string }) =>
  `${formatScreenAmount(value.amount)} ${value.currency}`
const quantity = (value: string | null, unit: string) =>
  value === null ? '미확인' : `${formatScreenAmount(value)} ${unit}`
const period = (value: { start: string; end: string; timeZone: string }) =>
  `${value.start} ~ ${value.end} · ${value.timeZone}`
type PlotRow = {
  readonly id: string
  readonly label: string
  readonly amount: string | null
  readonly value: string
  readonly partial?: boolean
}
function Plot({
  label,
  rows,
  onOpen,
}: {
  readonly label: string
  readonly rows: readonly PlotRow[]
  readonly onOpen: () => void
}) {
  const [table, setTable] = useState(false)
  // shortcut: 10진 원문은 보존하고 유한한 값만 막대 크기로 변환합니다. 정밀 그래프가 필요하면 서버 좌표를 추가합니다.
  const drawable = rows
    .map((row) => (row.amount === null ? null : Number(row.amount)))
    .map((value) => (value !== null && Number.isFinite(value) && value >= 0 ? value : null))
  const max = Math.max(1, ...drawable.filter((value): value is number => value !== null))
  return (
    <figure className={chart.figure} aria-label={label}>
      <figcaption className={chart.caption}>
        <h3 className={chart.title}>{label}</h3>
        <span className={chart.toggle} role="group" aria-label={`${label} 표시 방식`}>
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              className={chart.toggleButton}
              aria-pressed={table === value}
              onClick={() => setTable(value)}
            >
              {value ? '표로 보기' : '그래프로 보기'}
            </button>
          ))}
        </span>
      </figcaption>
      {table ? (
        <ScreenTable label={label} headings={['항목', '저장된 값']}>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">{row.label}</th>
              <td>{row.value}</td>
            </tr>
          ))}
        </ScreenTable>
      ) : (
        <div className={styles.plot}>
          {rows.map((row, index) => (
            <div className={styles.plotRow} key={row.id}>
              <span>{row.label}</span>
              <div className={styles.track}>
                {drawable[index] !== null && (
                  <span
                    className={row.partial ? styles.partial : styles.fill}
                    style={{ width: `${(drawable[index]! / max) * 100}%` }}
                  />
                )}
              </div>
              <strong>{row.value}</strong>
            </div>
          ))}
        </div>
      )}
      <ScreenAction onClick={onOpen}>고정 원천·제약 근거 보기</ScreenAction>
    </figure>
  )
}
function costText(cost: EnterpriseCostValueDto) {
  return cost.status === 'calculated'
    ? money(cost.value)
    : cost.status === 'unknown'
      ? `전체 미확인${cost.knownPartial ? ` · 확인 부분 ${money(cost.knownPartial)}` : ''}`
      : '해당 없음'
}
function EvaluationGraphs({
  evaluation,
  title,
  onOpen,
}: {
  readonly evaluation: DecisionPortfolioEvaluationView
  readonly title: string
  readonly onOpen: () => void
}) {
  return (
    <div className={acp.analysis}>
      <ScreenPanel title={title}>
        <ScreenTable
          label="조합의 선택 후보와 포함 조건"
          headings={['후보', '선택', '포함 조건', '선행 의존']}
        >
          {evaluation.choices.map((choice, index) => (
            <tr key={choice.id}>
              <th scope="row">
                <span className={styles.selectionText}>{choiceLabel(choice, index)}</span>
              </th>
              <td>{choice.selected ? '포함' : '제외'}</td>
              <td>{choice.required ? '필수' : '선택 가능'}</td>
              <td>
                {choice.dependsOnChoiceIds
                  .map((id) => {
                    const dependency = evaluation.choices.findIndex((row) => row.id === id)
                    return dependency < 0
                      ? '근거에서 확인'
                      : choiceLabel(evaluation.choices[dependency]!, dependency)
                  })
                  .join(', ') || '없음'}
              </td>
            </tr>
          ))}
        </ScreenTable>
        <p>
          {period(evaluation.g08.period)} · {evaluation.g08.currency} · 고정 평가
        </p>
        <p>
          판정 {statuses[evaluation.document.result.status]} · 예시 입력 의존{' '}
          {evaluation.document.result.syntheticDependency ? '있음' : '없음'}
        </p>
        <Plot
          label="비용 기준별 계획 총액"
          onOpen={onOpen}
          rows={Object.entries(evaluation.g08.costs).map(([id, cost]) => ({
            id,
            label: basisNames[id] ?? id,
            amount:
              cost.status === 'calculated'
                ? cost.value.amount
                : cost.status === 'unknown'
                  ? (cost.knownPartial?.amount ?? null)
                  : null,
            value: costText(cost),
            partial: cost.status === 'unknown',
          }))}
        />
        <p>
          각 비용 기준은 별도입니다. 막대를 합산하지 않습니다. 한 기간의 고정 총액이며 기간별 배분을
          추정하지 않습니다.
        </p>
      </ScreenPanel>
      <ScreenPanel title="공유 자원과 역할 시간">
        <ScreenTable label="고정 제약 판정" headings={['제약', '판정', '사유']}>
          {evaluation.g08.constraints.map((constraint, index) => (
            <tr key={`${constraint.id}:${index}`}>
              <th scope="row">
                {constraintLabel(evaluation, constraint.id, constraint.reasonCode)}
              </th>
              <td>{statuses[constraint.status]}</td>
              <td>
                {constraint.reasonCode
                  ? (reasons[constraint.reasonCode] ??
                    '판정에 필요한 조건을 확인해야 합니다. 고정 근거에서 원문을 확인하세요.')
                  : constraint.status === 'violated'
                    ? '고정한 한도 또는 기준을 충족하지 못했습니다.'
                    : constraint.status === 'feasible'
                      ? '고정한 조건을 충족합니다.'
                      : '판정에 필요한 조건을 확인해야 합니다.'}
              </td>
            </tr>
          ))}
        </ScreenTable>
        {evaluation.g09.resources.length === 0 && (
          <p>고정 평가에 연결한 공유 자원이 없습니다. 확보 용량은 미확인입니다.</p>
        )}
        {evaluation.g09.resources.map(({ revision, summary }) => (
          <div key={revision.id} className={styles.resource}>
            <p>
              {revision.name} · {period(revision.period)} · 모집단 {revision.populationId} · 상태{' '}
              {revision.lifecycle}
            </p>
            <Plot
              label={`${revision.name} 선택 수요와 용량`}
              onOpen={onOpen}
              rows={[
                ['demand', '선택 수요', summary.demand],
                ['capacity', '고정 용량', summary.capacity],
                ['reservation', '예약', summary.reservation],
                ['actual', '고정 사용 기록', summary.actual],
              ].map(([id, label, value]) => ({
                id: id!,
                label: label!,
                amount: value ?? null,
                value: quantity(value ?? null, revision.unit),
              }))}
            />
            <p>용량 판정 {statuses[summary.capacityStatus]} · 기술 SLO 보장 미검증</p>
          </div>
        ))}
        <ScreenTable
          label="자원 사용 원천 상태"
          headings={['사용 구분', '원천 성격', '확인 범위', '예시 입력 의존']}
        >
          {evaluation.g09.usageSources.map((source) => (
            <tr key={source.id}>
              <th scope="row">
                {{ demand: '수요', reservation: '예약', actual: '사용 기록' }[source.kind]}
              </th>
              <td>{source.datumBasis === 'observed' ? '관측 자료' : '가정 자료'}</td>
              <td>
                {source.completeness === 'complete' ? '확인' : '부분 자료 · 전체 수요 미확인'}
              </td>
              <td>{source.syntheticDependency ? '있음' : '없음'}</td>
            </tr>
          ))}
        </ScreenTable>
        <ScreenTable label="역할별 고정 공수" headings={['역할', '계획 시간']}>
          {Object.entries(evaluation.g08.humanMinutesByRole).map(([role, minutes]) => (
            <tr key={role}>
              <th scope="row">{role}</th>
              <td>{quantity(minutes, '분')}</td>
            </tr>
          ))}
        </ScreenTable>
      </ScreenPanel>
    </div>
  )
}
export function DecisionPortfolioScreen({
  dto,
  busy,
  onSelect,
  onCompare,
  onRefresh,
  onNext,
  onCheckAccess,
}: DecisionPortfolioScreenProps) {
  const [detail, setDetail] = useState<'selected' | 'comparison' | null>(null),
    [checking, setChecking] = useState(false)
  const request = useRef(0)
  const open = async (target: 'selected' | 'comparison') => {
    const current = ++request.current
    setDetail(null)
    setChecking(true)
    try {
      await onCheckAccess()
      if (request.current === current) setDetail(target)
    } catch {
      setDetail(null)
    } finally {
      if (request.current === current) setChecking(false)
    }
  }
  const selected = dto.evaluation,
    compare = dto.comparison?.evaluation,
    evidence = detail === 'selected' ? selected : detail === 'comparison' ? compare : null
  const ids = [
    ...dto.evaluations.items.map((item) => item.id),
    ...(selected ? [selected.id] : []),
    ...(compare ? [compare.id] : []),
  ]
  const evaluationHref = (entry: DecisionPortfolioEvaluationView) =>
    `/enterprise/${dto.organizationId}/portfolios/${dto.portfolio.identity.id}/decision?${new URLSearchParams({ dataMode: dto.dataMode, evaluationId: entry.id, fingerprint: entry.document.fingerprint })}`
  return (
    <div className={acp.surface}>
      <PageHeader
        title={dto.portfolio.revision.name}
        description="저장된 투자 조합의 비용·공유 자원·제약과 현재 선택·승인·배정을 확인합니다."
      />
      <ScreenNotice title="저장 평가 조회">
        실제 고객 연동은 보류합니다. 계획 비용과 투자 선택, 한도 승인, 예산 배정, 지급은 서로 다른
        사건입니다. 최적 투자·실현 ROI·기술 SLO를 보장하지 않습니다.
      </ScreenNotice>
      <ScreenPanel title="검토할 저장 평가 선택">
        <p>{dto.portfolio.revision.purpose}</p>
        <div className={styles.controls}>
          <label>
            고정 조합 평가
            <select
              aria-label="고정 조합 평가"
              value={selected?.id ?? ''}
              disabled={busy || checking}
              onChange={(event) => onSelect(event.target.value)}
            >
              <option value="">평가를 선택하세요</option>
              {selected &&
                !dto.evaluations.items.some(
                  (item) =>
                    item.id === selected.id &&
                    item.document.fingerprint === selected.document.fingerprint,
                ) && (
                  <option value={selected.id}>
                    {evaluationLabel(selected, ids)} · 현재 목록 밖
                  </option>
                )}
              {dto.evaluations.items
                .filter(
                  (item) =>
                    item.id !== selected?.id ||
                    item.document.fingerprint === selected.document.fingerprint,
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {evaluationLabel(item, ids)}
                  </option>
                ))}
            </select>
            {selected && (
              <span className={styles.selectionText}>{evaluationLabel(selected, ids)}</span>
            )}
          </label>
          <label>
            명시적으로 비교할 평가
            <select
              aria-label="명시적으로 비교할 평가"
              value={compare?.id ?? ''}
              disabled={!selected || busy || checking}
              onChange={(event) => onCompare(event.target.value)}
            >
              <option value="">비교하지 않음</option>
              {compare &&
                !dto.evaluations.items.some(
                  (item) =>
                    item.id === compare.id &&
                    item.document.fingerprint === compare.document.fingerprint,
                ) && (
                  <option value={compare.id}>{evaluationLabel(compare, ids)} · 현재 목록 밖</option>
                )}
              {dto.evaluations.items
                .filter(
                  (item) =>
                    item.id !== selected?.id &&
                    (item.id !== compare?.id ||
                      item.document.fingerprint === compare.document.fingerprint),
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {evaluationLabel(item, ids)}
                  </option>
                ))}
            </select>
            {!selected && <span>먼저 고정 조합 평가를 선택하세요.</span>}
            {compare && (
              <span className={styles.selectionText}>{evaluationLabel(compare, ids)}</span>
            )}
          </label>
          <ScreenAction
            unavailable={busy || checking}
            unavailableReason={
              checking ? '현재 조회 권한을 확인하고 있습니다.' : '평가 자료를 조회하고 있습니다.'
            }
            onClick={onRefresh}
          >
            현재 권한으로 다시 조회
          </ScreenAction>
        </div>
        {dto.evaluations.items.length === 0 && (
          <p>현재 목록에서 조회할 수 있는 저장 평가가 없습니다.</p>
        )}
        {!selected && (
          <p>
            고정 평가를 선택하면 비용 기준별 계획 총액과 공유 자원·역할 시간을 표시합니다. 최신
            평가를 자동 선택하지 않습니다.
          </p>
        )}
        {dto.evaluations.nextCursor && (
          <>
            <p>저장 평가 목록은 일부 범위입니다.</p>
            <ScreenAction
              unavailable={busy || checking || !onNext}
              unavailableReason={
                checking
                  ? '현재 조회 권한을 확인하고 있습니다.'
                  : busy
                    ? '평가 자료를 조회하고 있습니다.'
                    : '다음 목록 조회 기능이 현재 연결되지 않았습니다.'
              }
              onClick={onNext}
            >
              저장 평가 다음 목록
            </ScreenAction>
          </>
        )}
      </ScreenPanel>
      {selected && (
        <>
          <EvaluationGraphs
            evaluation={selected}
            title="선택한 고정 조합"
            onOpen={() => void open('selected')}
          />
          <ScreenLink href={evaluationHref(selected)}>같은 고정 평가 링크</ScreenLink>
        </>
      )}
      {dto.comparison && (
        <>
          <ScreenNotice
            title={dto.comparison.status === 'limited' ? '비교 범위 제한' : '선택한 두 평가 비교'}
            warning={dto.comparison.status === 'limited'}
          >
            {dto.comparison.reasonCode
              ? (reasons[dto.comparison.reasonCode] ??
                '직접 비교할 조건을 확인해야 합니다. 고정 근거에서 원문을 확인하세요.')
              : '동일한 기간·통화·업무 범위에서 저장 평가를 비교합니다.'}{' '}
            평가마다 원천을 유지하며 차액과 순위를 임의 계산하지 않습니다.
          </ScreenNotice>
          <EvaluationGraphs
            evaluation={dto.comparison.evaluation}
            title="명시적으로 선택한 비교 조합"
            onOpen={() => void open('comparison')}
          />
        </>
      )}
      <details className={acp.disclosure}>
        <summary>현재 선택·승인·예산 배정 기록</summary>
        <div className={acp.content}>
          <ScreenPanel title="현재 선택·승인·예산 배정">
            <p>
              투자 선택:{' '}
              {dto.current.decision
                ? `${statuses[dto.current.decision.disposition ?? 'selected']} · ${dto.current.decision.recordedAt}`
                : '기록 없음'}
            </p>
            <p>
              한도 승인:{' '}
              {dto.current.authorization
                ? `${money(dto.current.authorization.limit)} · ${basisNames[dto.current.authorization.budgetBasis]} · ${period(dto.current.authorization.period)}`
                : '기록 없음'}
            </p>
            <p>
              {dto.current.matchesSelectedEvaluation
                ? '선택 기록이 선택한 고정 평가를 참조합니다.'
                : '선택 기록과 고정 평가의 일치 미확인'}
            </p>
            <p>
              {dto.current.matchesAuthorizedEvaluation
                ? '승인 기록이 선택한 고정 평가를 참조합니다.'
                : '승인 기록과 고정 평가의 일치 미확인'}
            </p>
            {dto.current.budget ? (
              <ScreenTable label="승인 한도와 배정 대사" headings={['구분', '현재 기록 금액']}>
                {Object.entries(dto.current.budget.summary).map(([key, value]) => (
                  <tr key={key}>
                    <th scope="row">
                      {{
                        limit: '승인 한도',
                        limitUsed: '배정 사용액',
                        cashPaid: '지급 기록',
                        remaining: '잔액',
                      }[key] ?? key}
                    </th>
                    <td>{money(value)}</td>
                  </tr>
                ))}
              </ScreenTable>
            ) : (
              <p>예산 배정 자료 미확인</p>
            )}
          </ScreenPanel>
        </div>
      </details>
      {checking && <p role="status">고정 원천의 현재 권한을 확인합니다.</p>}
      {evidence && (
        <SideDrawer
          title="고정 조합 원천과 조건"
          onClose={() => {
            request.current++
            setDetail(null)
          }}
        >
          <p className={styles.selectionText}>평가 지문 {evidence.document.fingerprint}</p>
          <p className={styles.selectionText}>
            추적 화면 ID: G08 비용 기준별 계획 총액 · G09 공유 자원과 역할 시간
          </p>
          <p className={styles.selectionText}>
            기간 {period(evidence.g08.period)} · {evidence.g08.currency}
          </p>
          <ScreenTable label="고정 원천 비용" headings={['비용 기준', '전체와 확인 부분']}>
            {Object.entries(evidence.g08.costs).map(([basis, cost]) => (
              <tr key={basis}>
                <th scope="row">{basisNames[basis] ?? basis}</th>
                <td>
                  <CostValueCell cost={cost} reasonLabel="전체 비용 미확인" />
                </td>
              </tr>
            ))}
          </ScreenTable>
          <ScreenTable label="고정 제약 원문" headings={['제약 참조', '판정', '사유 코드']}>
            {evidence.g08.constraints.map((constraint, index) => (
              <tr key={`${constraint.id}:${index}`}>
                <th scope="row">{constraint.id}</th>
                <td>{constraint.status}</td>
                <td>{constraint.reasonCode ?? '없음'}</td>
              </tr>
            ))}
          </ScreenTable>
          {detail === 'comparison' && dto.comparison?.reasonCode && (
            <p className={styles.selectionText}>비교 제한 원문: {dto.comparison.reasonCode}</p>
          )}
          <ScreenTable
            label="고정 후보 의존과 배제"
            headings={['후보', '선택', '필수', '선행 후보', '배제 그룹']}
          >
            {evidence.choices.map((choice, index) => (
              <tr key={choice.id}>
                <th scope="row">
                  <span className={styles.selectionText}>{choiceLabel(choice, index)}</span>
                  <details>
                    <summary>고정 안건 참조</summary>
                    <p>{choice.id}</p>
                    <p>
                      안건 개정 {choice.caseRevisionId} · 평가 {choice.evaluationRunId} · 지문{' '}
                      {choice.evaluationFingerprint}
                    </p>
                  </details>
                </th>
                <td>{choice.selected ? '포함' : '제외'}</td>
                <td>{choice.required ? '필수' : '선택 가능'}</td>
                <td>{choice.dependsOnChoiceIds.join(', ') || '없음'}</td>
                <td>{choice.exclusiveGroupId ?? '없음'}</td>
              </tr>
            ))}
          </ScreenTable>
          <p className={styles.selectionText}>
            경제 원천 {evidence.document.result.sourceEconomicEventIds.join(', ') || '없음'}
          </p>
          <p className={styles.selectionText}>
            누락 선행 {evidence.document.result.missingDependencyChoiceIds.join(', ') || '없음'}
          </p>
        </SideDrawer>
      )}
    </div>
  )
}
