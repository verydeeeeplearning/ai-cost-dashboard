'use client'

import { usePresentationNavigation } from './presentation-navigation-context'
import { useState, type ReactNode } from 'react'
import type {
  DecisionWorkspaceDto,
  DecisionWorkspaceGraphDetailDto,
} from '@/application/enterprise/dtos/decision-workspace'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import {
  decisionCostChartBars,
  decisionQualityChartPoint,
} from '@/application/enterprise/mappers/decision-comparison-graphs'
import { SideDrawer } from '@/presentation/components/side-drawer'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
  formatScreenAmount,
} from './screen-primitives'
import chart from '@/presentation/components/period-cost-chart.module.css'
import styles from './decision-workspace.module.css'
import acp from './acp-decision-review.module.css'
import { tcaCategoryNames } from './tca-ledger-editor'

const moneyOf = (cost: EnterpriseCostValueDto) =>
  cost.status === 'calculated'
    ? cost.value
    : cost.status === 'unknown'
      ? cost.knownPartial
      : undefined
const exactMoney = (cost: EnterpriseCostValueDto) => {
  const money = moneyOf(cost)
  return money ? `${formatScreenAmount(money.amount)} ${money.currency}` : null
}
const constraintText = { satisfied: '충족', violated: '미충족', undetermined: '미확인' } as const
const constraintNames = {
  quality: '품질',
  budget: '예산',
  human_minutes: '공수',
  response_time_ms: '응답시간',
} as const
const comparisonReasons: Readonly<Record<string, string>> = {
  PERIOD_DIFFERENT: '평가 기간이 안건과 다릅니다.',
  BASELINE_PERIOD_DIFFERENT: '기준안의 평가 기간이 안건과 다릅니다.',
  CURRENCY_DIFFERENT: '통화가 안건과 다릅니다.',
  OUTCOME_DEFINITION_DIFFERENT: '성과 정의가 안건과 다릅니다.',
  REQUIREMENT_DIFFERENT: '요구 조건이 안건과 다릅니다.',
  BASELINE_DEFINITION_DIFFERENT: '기준안의 성과 정의나 요구 조건이 안건과 다릅니다.',
  COST_SCOPE_DIFFERENT: '비용에 포함한 범위가 기준안과 다릅니다.',
  TCA_BOUNDARY_SCOPE_DIFFERENT: '비용에 포함한 범위나 적용 정책이 기준안과 다릅니다.',
  DENOMINATOR_DIFFERENT: '성과의 대상·단위·측정 방식이 기준안과 다릅니다.',
  DENOMINATOR_QUANTITY_DIFFERENT: '성과 수량이 기준안과 다릅니다.',
  PROVIDER_SUPPORT_SCOPE_DIFFERENT: '공급업체 지원 범위가 기준안과 다릅니다.',
  PROVIDER_INCLUDED_SERVICES_DIFFERENT: '공급업체에 포함된 서비스가 기준안과 다릅니다.',
  PROVIDER_SUPPORT_SCOPE_UNCONFIRMED: '공급업체 지원 범위를 확인하지 못했습니다.',
  COMPARISON_SCOPE_UNCONFIRMED: '비용 범위·성과·요구 조건의 비교 근거가 부족합니다.',
}
function ComparisonLimit({ point }: { readonly point: DecisionWorkspaceGraphDetailDto['point'] }) {
  if (point.claimEligibility.directCostComparison) return null
  return (
    <span>
      <strong>직접 비용 비교 불가</strong>
      <span>
        {' '}
        ·{' '}
        {point.comparability.differences.length
          ? point.comparability.differences
              .map(
                (reason) =>
                  comparisonReasons[reason] ?? '대안과 기준안의 비교 조건을 확인해야 합니다.',
              )
              .join(' ')
          : '현재 비용과 기준안의 근거로 직접 비교할 수 없습니다.'}
      </span>
    </span>
  )
}
const costExplanation = (cost: EnterpriseCostValueDto) =>
  cost.status === 'not_applicable'
    ? '이 평가 범위에 적용하지 않는 비용입니다.'
    : '확인하지 못한 비용 항목이 있습니다.'

function QualityMeasurement({
  point,
  id,
}: {
  readonly point: DecisionWorkspaceGraphDetailDto['point']
  readonly id?: string
}) {
  const quality = point.quality,
    measured = quality.measurement
  const plot = decisionQualityChartPoint(quality.value)
  if (!plot || !measured?.counts || measured.counts.jointPassed === null)
    return <span id={id}>품질 수치 미확인</span>
  return (
    <span className={styles.amount} id={id}>
      <strong>{plot.percentage}%</strong>
      <small>
        평가 {formatScreenAmount(measured.counts.evaluated)}건 중{' '}
        {formatScreenAmount(measured.counts.jointPassed)}건 통과
      </small>
      <small>
        누락 {formatScreenAmount(measured.counts.missing)}건 · 품질 자료 ·{' '}
        {measured.sampleMethod === 'full_population' ? '전체 조사' : '표본'}
      </small>
    </span>
  )
}

function QualityFigure({
  points,
  name,
  onDetails,
}: {
  readonly points: DecisionWorkspaceDto['table']
  readonly name: (id: string) => string
  readonly onDetails: (graphId: 'G03' | 'G04', pointId: string) => void
}) {
  const [table, setTable] = useState(false)
  return (
    <figure className={chart.figure}>
      <figcaption className={chart.caption}>
        <span>
          품질·SLO를 함께 통과한 비율입니다. 측정한 범위를 표시하며 전체 모집단의 성과나 제약 충족을
          확정하지 않습니다.
        </span>
        <span role="group" aria-label="공동 품질 통과율 표시 방식" className={chart.toggle}>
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
        <ScreenTable
          label="대안별 공동 품질·SLO 통과율"
          headings={['대안', '공동 통과율·측정 범위', '근거']}
        >
          {points.map((point) => (
            <tr key={point.pointId}>
              <th scope="row">{name(point.alternativeRevisionId)}</th>
              <td>
                <QualityMeasurement point={point} />
              </td>
              <td>
                <ScreenAction onClick={() => onDetails('G04', point.pointId)}>
                  품질 근거
                </ScreenAction>
              </td>
            </tr>
          ))}
        </ScreenTable>
      ) : (
        <div className={styles.bars} aria-label="대안별 공동 품질 통과율 그래프">
          {points.map((point) => {
            const plot = decisionQualityChartPoint(point.quality.value)
            return (
              <button
                type="button"
                key={point.pointId}
                className={styles.costRow}
                aria-label={`${name(point.alternativeRevisionId)} 품질 근거`}
                aria-describedby={`quality-${point.pointId}`}
                onClick={() => onDetails('G04', point.pointId)}
              >
                <span className={styles.rowTitle}>{name(point.alternativeRevisionId)}</span>
                <span className={styles.plot} aria-hidden="true">
                  {plot && (
                    <span
                      className={styles.bar}
                      data-partial={
                        point.quality.measurement?.syntheticDependency ||
                        point.quality.measurement?.sampleMethod !== 'full_population' ||
                        point.quality.measurement?.counts?.missing !== '0'
                      }
                      data-zero={plot.width === 0}
                      style={{ left: '0%', width: plot.width === 0 ? '2px' : `${plot.width}%` }}
                    />
                  )}
                </span>
                <QualityMeasurement point={point} id={`quality-${point.pointId}`} />
                <span className={styles.evidenceAction}>품질 근거 보기</span>
              </button>
            )
          })}
          <p className={styles.axis}>0~100% 동일 축 · 미확인 값은 0%로 그리지 않습니다.</p>
        </div>
      )}
    </figure>
  )
}

export function DecisionWorkspaceScreen({
  view,
  onDetails,
  onEvaluate,
  busy,
  analysis,
  modelCosts,
}: {
  readonly view: DecisionWorkspaceDto
  readonly onDetails: (graphId: 'G03' | 'G04', pointId: string) => void
  readonly onEvaluate: () => void
  readonly busy: boolean
  readonly analysis?: ReactNode
  readonly modelCosts?: ReactNode
}) {
  const [display, setDisplay] = useState<'chart' | 'table'>('chart')
  const name = (id: string) =>
    view.decisionCase.alternatives.find((a) => a.id === id)?.name ?? '대안'
  const { bars, signed, zero } = decisionCostChartBars(view.table.map((p) => p.cost))
  const evaluate = view.actions.find((a) => a.actionId === 'evaluate_automatic')
  const ranked = Boolean(view.summary.fullTcaRanking?.length)
  const firstComparisonLimit = view.table.find(
    (point) => !point.claimEligibility.directCostComparison,
  )
  const period = view.comparisonScope.period
  const collectionTime = view.freshness.dataThrough
    ? new Intl.DateTimeFormat('sv-SE', {
        timeZone: period.timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(new Date(view.freshness.dataThrough))
    : null
  return (
    <div className={acp.surface}>
      <div className={styles.context}>
        <span>
          {period.start.slice(0, 10)} ~ {period.end.slice(0, 10)} · 종료 시점 제외 ·{' '}
          {period.timeZone} · {view.comparisonScope.currency} ·{' '}
          {view.comparisonScope.costBasis === 'cash' ? '현금 지출' : '기간 원가'}
        </span>
        <strong>고정 평가</strong>
      </div>
      <div className={styles.heading}>
        <p>{view.decisionCase.revision.purpose}</p>
        <ScreenAction
          unavailable={busy || !evaluate?.available}
          unavailableReason="현재 권한·안건 상태에서 새 평가를 만들 수 없습니다."
          onClick={onEvaluate}
        >
          현재 자료로 기준안 평가
        </ScreenAction>
      </div>
      <ScreenNotice
        title={
          ranked ? '비용 순위와 품질 조건을 함께 확인하세요.' : '전체 비용 순위를 정할 수 없습니다.'
        }
        warning={!ranked}
      >
        확인된 부분과 빠진 비용을 구분하며, 품질·선택 조건 확인 전에는 비용만으로 선택하지 않습니다.
        {!ranked && firstComparisonLimit && (
          <div className={styles.nextEvidence}>
            <span>
              확인할 비교 제한 · {name(firstComparisonLimit.alternativeRevisionId)} ·{' '}
              {comparisonReasons[firstComparisonLimit.comparability.differences[0] ?? ''] ??
                '현재 비용과 기준안의 근거로 직접 비교할 수 없습니다.'}
            </span>
            <ScreenAction onClick={() => onDetails('G03', firstComparisonLimit.pointId)}>
              {name(firstComparisonLimit.alternativeRevisionId)} 비교 제한의 비용 근거 보기
            </ScreenAction>
          </div>
        )}
      </ScreenNotice>
      {view.freshness.headChanged && (
        <ScreenNotice title="안건이 변경된 뒤의 과거 평가입니다." warning>
          이 화면은 당시의 고정 조건을 유지합니다. 현재 안건에서 새 평가를 만들어 비교하세요.
        </ScreenNotice>
      )}
      <div className={acp.analysis}>
        <ScreenPanel title="대안별 비용과 확인 범위" id="decision-comparison">
          <figure className={chart.figure}>
            <figcaption className={chart.caption}>
              <p>막대는 확인된 금액입니다. 점선 막대는 전체 비용의 일부입니다.</p>
              <span role="group" aria-label="대안 비용 표시 방식" className={chart.toggle}>
                <button
                  className={chart.toggleButton}
                  type="button"
                  aria-pressed={display === 'chart'}
                  onClick={() => setDisplay('chart')}
                >
                  그래프로 보기
                </button>
                <button
                  className={chart.toggleButton}
                  type="button"
                  aria-pressed={display === 'table'}
                  onClick={() => setDisplay('table')}
                >
                  표로 보기
                </button>
              </span>
            </figcaption>
            {display === 'chart' ? (
              <div className={styles.bars} aria-label="대안별 비용 그래프">
                {view.table.map((point, index) => {
                  const money = moneyOf(point.cost),
                    bar = bars[index]
                  return (
                    <button
                      type="button"
                      key={point.pointId}
                      className={styles.costRow}
                      aria-label={`${name(point.alternativeRevisionId)} 비용 근거`}
                      onClick={() => onDetails('G03', point.pointId)}
                    >
                      <span className={styles.rowTitle}>
                        {name(point.alternativeRevisionId)}
                        {point.modelCostOrigin && <small>고정 모델의 조건부 직접비</small>}
                        {point.alternativeRevisionId ===
                          view.summary.baselineAlternativeRevisionId && (
                          <small>현행 운영 기준안</small>
                        )}
                      </span>
                      <span className={styles.plot} aria-hidden="true">
                        <span className={styles.zero} style={{ left: `${zero}%` }} />
                        {bar && (
                          <span
                            className={styles.bar}
                            data-partial={point.cost.status === 'unknown'}
                            data-zero={bar.isZero}
                            style={{
                              left: `${bar.left}%`,
                              width: bar.isZero ? '2px' : `${bar.width}%`,
                            }}
                          />
                        )}
                      </span>
                      <span className={styles.amount}>
                        {exactMoney(point.cost) ??
                          (point.cost.status === 'not_applicable'
                            ? '비용 적용 불가'
                            : '비용 미확인')}
                        <small>
                          {point.cost.status === 'unknown' && money
                            ? '확인된 부분 · 전체 비용 미확인'
                            : point.cost.status === 'calculated'
                              ? '고정 평가 금액'
                              : point.cost.status === 'not_applicable'
                                ? '이 평가 범위에 적용하지 않는 비용'
                                : '금액 근거 필요'}
                        </small>
                        <small>
                          <ComparisonLimit point={point} />
                        </small>
                      </span>
                      <span className={styles.evidenceAction}>비용 근거 보기</span>
                    </button>
                  )
                })}
                <p className={styles.axis}>
                  {signed ? '음수 비용 ← 0 → 양수 비용' : '0에서 시작하는 동일 금액 축'} ·{' '}
                  {view.comparisonScope.currency}
                </p>
              </div>
            ) : (
              <ScreenTable
                label="대안별 고정 비용과 품질"
                headings={['대안', '비용', '품질', '근거']}
              >
                {view.table.map((point) => (
                  <tr key={point.pointId}>
                    <th scope="row">{name(point.alternativeRevisionId)}</th>
                    <td>
                      {point.modelCostOrigin && <div>고정 모델의 조건부 직접비</div>}
                      <CostValueCell cost={point.cost} reasonLabel={costExplanation(point.cost)} />
                      {exactMoney(point.cost) && <div>{exactMoney(point.cost)}</div>}
                      <div>
                        <ComparisonLimit point={point} />
                      </div>
                    </td>
                    <td>
                      <QualityMeasurement point={point} />
                    </td>
                    <td>
                      <ScreenAction onClick={() => onDetails('G03', point.pointId)}>
                        비용 근거
                      </ScreenAction>
                    </td>
                  </tr>
                ))}
              </ScreenTable>
            )}
          </figure>
        </ScreenPanel>
        <ScreenPanel title="선택 전에 확인할 품질·제약 조건">
          {view.table.some((point) => point.quality.value !== null) ? (
            <QualityFigure points={view.table} name={name} onDetails={onDetails} />
          ) : (
            <>
              <p>품질 수치 미확인</p>
              <p>
                고정 원천과 품질 정의를 연결하지 못했습니다. 비용이 낮아도 품질 통과를 뜻하지
                않습니다.
              </p>
            </>
          )}
          <ul className={styles.qualityList}>
            {view.table.map((point) => (
              <li key={point.pointId}>
                <strong>{name(point.alternativeRevisionId)}</strong>
                <span>
                  {point.quality.constraintResults.length
                    ? point.quality.constraintResults
                        .map((c) => {
                          const kind = view.decisionCase.revision.constraints.find(
                            (v) => v.id === c.constraintId,
                          )?.kind
                          const label = kind ? constraintNames[kind] : '조건'
                          return `${c.required ? '필수' : '참고'} ${label} ${constraintText[c.status]}`
                        })
                        .join(' · ')
                    : '고정 제약 조건 없음'}
                </span>
                <ScreenAction onClick={() => onDetails('G04', point.pointId)}>
                  품질·조건 근거
                </ScreenAction>
              </li>
            ))}
          </ul>
        </ScreenPanel>
      </div>
      <ScreenPanel title="아직 확인되지 않은 정보">
        {!analysis && <p>비용 추이·변화 요인·전환 조건은 아직 제공하지 않습니다.</p>}
        {view.freshness.sourceStatus === 'reported' ? (
          <p>
            {collectionTime
              ? `평가에 사용한 ${view.freshness.sourceCount}개 원천의 공통 수집 기준 시각은 ${collectionTime} (${period.timeZone})입니다.`
              : '수집 기준일이 확인되지 않은 원천이 있습니다.'}{' '}
            각 원천의 마지막 정상 수집 기록입니다.
            {view.freshness.hasMore && ' 추가로 수집할 자료가 남아 있습니다.'} 수집 실패·지연 상태는
            추가 확인이 필요합니다.
          </p>
        ) : (
          <p>평가에 사용한 원천의 수집 기준일은 아직 확인되지 않았습니다.</p>
        )}
        <p>
          이 화면은 {view.freshness.evaluationCreatedAt.slice(0, 10)}에 고정한 평가입니다. 새로
          수집한 자료를 비용에 적용하려면 새 평가가 필요합니다.
        </p>
        <p>다른 대안의 자동 계산과 비용 범위·품질 근거를 연결한 뒤 비교 범위를 넓힙니다.</p>
      </ScreenPanel>
      {analysis && (
        <details className={acp.disclosure}>
          <summary>비용 변화·선택이 바뀌는 조건</summary>
          <div className={acp.content}>{analysis}</div>
        </details>
      )}
      {modelCosts && (
        <details className={acp.disclosure}>
          <summary>공개 자료·임금·GPU·전력 설정</summary>
          <div className={acp.content}>{modelCosts}</div>
        </details>
      )}
    </div>
  )
}

export function DecisionWorkspaceDetail({
  detail,
  name,
  onClose,
  constraints,
}: {
  readonly detail: DecisionWorkspaceGraphDetailDto | null
  readonly name: string
  readonly onClose: () => void
  readonly constraints?: DecisionCaseViewDto['revision']['constraints']
}) {
  const presentation = usePresentationNavigation()
  return (
    <SideDrawer
      title={
        detail
          ? `${name} · ${detail.graphId === 'G03' ? '비용' : '품질·조건'} 근거`
          : `${name} · 고정 근거 확인`
      }
      onClose={onClose}
    >
      {detail ? (
        <div className={styles.detail}>
          {detail.point.modelCostOrigin && (
            <ScreenNotice title="공개 가격과 업무 가정에 따른 조건부 비용입니다.">
              실제 청구·지급·실현 절감으로 해석하지 않습니다.
              {detail.point.modelCostOrigin.unclassifiedFixedCost && (
                <>
                  {' '}
                  분류 미확인 고정비{' '}
                  {formatScreenAmount(
                    detail.point.modelCostOrigin.unclassifiedFixedCost.amount,
                  )}{' '}
                  {detail.point.modelCostOrigin.unclassifiedFixedCost.currency}는 이 부분 금액에
                  포함하지 않았습니다.
                </>
              )}
            </ScreenNotice>
          )}
          <p>
            {detail.syntheticDependency && presentation?.discloseInputOrigin !== false
              ? '예시 입력의 고정 평가입니다.'
              : '고정 평가의 근거입니다.'}
          </p>
          <CostValueCell
            cost={detail.point.cost}
            reasonLabel={costExplanation(detail.point.cost)}
          />
          {exactMoney(detail.point.cost) && <p>{exactMoney(detail.point.cost)}</p>}
          <p>전체 비용 범위와 품질 표본을 확인하기 전에는 이 금액만으로 선택하지 않습니다.</p>
          <h3>확인 범위</h3>
          <p>
            {detail.point.modelCostOrigin
              ? '조건부 직접비 · 전체 비용 미확인'
              : detail.point.coverage === 'full_tca'
                ? detail.point.cost.status === 'calculated'
                  ? '전체 비용 경계'
                  : '전체 비용을 검토 대상으로 삼았으며 현재 확인된 비용은 일부입니다.'
                : '일부 비용 또는 미확인 비용 경계'}
          </p>
          <ComparisonLimit point={detail.point} />
          {detail.graphId === 'G04' && (
            <>
              <h3>고정 원천의 공동 품질·SLO 통과율</h3>
              <QualityMeasurement point={detail.point} />
              <p>측정한 범위의 비율입니다. 전체 모집단의 성과나 제약 충족을 확정하지 않습니다.</p>
              {detail.point.quality.sourceBasis && (
                <details>
                  <summary>고정 품질 정의와 정책</summary>
                  <p>정책 개정: {detail.point.quality.sourceBasis.bindingRevisionId}</p>
                  <p>
                    결과 정의:{' '}
                    {detail.point.quality.measurement?.manifest.binding?.definitionRevisionId}
                  </p>
                  <p>정책·원천·측정값 지문: {detail.point.quality.sourceBasis.fingerprint}</p>
                </details>
              )}
              <h3>고정 제약 조건의 판정</h3>
              {detail.point.quality.constraintResults.length ? (
                <ul>
                  {detail.point.quality.constraintResults.map((result) => {
                    const constraint = constraints?.find((c) => c.id === result.constraintId)
                    return (
                      <li key={result.constraintId}>
                        <strong>
                          {result.required ? '필수' : '참고'}{' '}
                          {constraint ? constraintNames[constraint.kind] : '조건'} ·{' '}
                          {constraintText[result.status]}
                        </strong>
                        {constraint && (
                          <p>
                            고정 조건: {formatScreenAmount(constraint.threshold)}
                            {constraint.kind === 'budget'
                              ? ` ${detail.comparisonScope.currency}`
                              : constraint.kind === 'human_minutes'
                                ? '분'
                                : constraint.kind === 'response_time_ms'
                                  ? `ms · ${constraint.statistic}`
                                  : ''}{' '}
                            {constraint.operator === 'gte' ? '이상' : '이하'}
                            {constraint.kind === 'budget'
                              ? constraint.costScope === 'direct_only'
                                ? ' · 직접비 한도'
                                : ' · 전체 비용 한도'
                              : ''}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p>이 평가에 고정한 제약 조건이 없습니다.</p>
              )}
              <p>판정은 당시 고정 조건의 결과이며, 정량 품질 표본을 새로 확인한 결과는 아닙니다.</p>
            </>
          )}
          {detail.point.cost.status === 'unknown' && detail.point.cost.missingFields.length > 0 && (
            <>
              <h3>추가 비용 근거가 필요한 항목</h3>
              <ul>
                {[
                  ...new Set(
                    detail.point.cost.missingFields.map(
                      (field) =>
                        tcaCategoryNames[
                          field.replace(/^category\./, '') as keyof typeof tcaCategoryNames
                        ] ?? '대안 비용의 추가 근거',
                    ),
                  ),
                ].map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            </>
          )}
          {detail.point.quality.value === null && (
            <>
              <h3>정량 품질</h3>
              <p>측정값·표본·추정 범위가 이 평가에 고정되지 않았습니다.</p>
            </>
          )}
          <details>
            <summary>고정 평가 식별 정보</summary>
            <dl>
              <dt>평가</dt>
              <dd>{detail.context.evaluationRunId}</dd>
              <dt>지문</dt>
              <dd>{detail.basis.fingerprint}</dd>
              <dt>고정 시각</dt>
              <dd>{detail.basis.createdAt}</dd>
              <dt>연결 TCA</dt>
              <dd>{detail.point.tcaInputs.length}건</dd>
            </dl>
          </details>
        </div>
      ) : (
        <p className={styles.detail} role="status">
          같은 평가의 근거와 현재 권한을 확인하고 있습니다.
        </p>
      )}
    </SideDrawer>
  )
}
