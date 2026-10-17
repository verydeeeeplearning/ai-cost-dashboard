'use client'
import { useId, useState } from 'react'
import { buildSupplyChainDecisionSummary } from '@/presentation/enterprise/supply-chain-decision-summary'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import {
  decisionCostChartBars,
  decisionQualityChartPoint,
} from '@/application/enterprise/mappers/decision-comparison-graphs'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import { SideDrawer } from '@/presentation/components/side-drawer'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
  formatScreenAmount,
} from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/decision-workspace.module.css'
import screenStyles from '@/presentation/enterprise/screens.module.css'
import acp from '@/presentation/enterprise/acp-decision-review.module.css'

interface Props {
  readonly value: SupplyChainComparisonDto
  readonly canFreeze: boolean
  readonly busy?: boolean
  readonly freezeReason?: string
  readonly onFreeze: () => void
}
const eligibility = {
  eligible: '해당 조건에서 확인',
  excluded: '필수 조건 미충족',
  pending_validation: '조건 확인 필요',
} as const
const condition = { quality: '품질', slo: 'SLO', capability: '능력·언어', policy: '정책' } as const
const state = { pass: '충족', fail: '미충족', unknown: '미확인' } as const
const coverage = {
  direct_only: '직접비 범위',
  full_tca: '전체 TCA 범위',
  unknown: '비용 범위 미확인',
} as const
const costBasis = {
  cash: '현금 지급',
  period_cost: '기간 원가',
  commitment: '약정',
  incremental: '추가 비용',
  avoidable: '회피 가능한 비용',
} as const
const constraintKind = {
  budget: '예산',
  quality: '품질',
  human_minutes: '공수',
  response_time_ms: '응답시간',
} as const
const constraintState = { satisfied: '충족', violated: '미충족', undetermined: '미확인' } as const
const supplyMode = {
  realtime: '실시간',
  batch: '배치',
  flex: '유연 처리',
  reserve: '예약',
  fallback: '대체 경로',
} as const
const resourceValue = (value: string | null, unit: string) =>
  value === null ? '미확인' : formatScreenAmount(value) + unit
type ProvidedCosts = NonNullable<SupplyChainComparisonDto['rows'][number]['providedCosts']>
const providedAmount = (amount: string | null, currency: string) =>
  amount === null ? '미확인' : formatScreenAmount(amount) + ' ' + currency
const providedUnitCost = (costs: ProvidedCosts) =>
  costs.unitCost === null
    ? '미확인'
    : providedAmount(costs.unitCost, costs.currency) +
      '/' +
      (costs.context.unit === 'request' ? '요청' : '건')
const money = (cost: EnterpriseCostValueDto) =>
  cost.status === 'calculated'
    ? cost.value
    : cost.status === 'unknown'
      ? cost.knownPartial
      : undefined

/** 표와 근거는 같은 서버 projection의 원값을 읽습니다. 비용·품질을 다시 계산하지 않습니다. */
export function DecisionSupplyChainComparison({
  value,
  canFreeze,
  busy = false,
  freezeReason,
  onFreeze,
}: Props) {
  const [selected, setSelected] = useState<{ projectionHash: string; id: string } | null>(null)
  const freezeReasonId = useId()
  if (value.format !== 'ai-cost-dashboard/token-supply-chain-comparison' || value.version !== 1)
    return <p role="alert">지원하지 않는 비교 형식입니다. 현재 자료를 다시 조회하세요.</p>
  const detail =
    selected?.projectionHash === value.projectionHash
      ? value.rows.find((row) => row.alternativeRevisionId === selected.id)
      : undefined
  const bars = decisionCostChartBars(value.rows.map((row) => row.cost))
  const summary = buildSupplyChainDecisionSummary(value)
  const blocked = summary.items.filter(
    (item) =>
      item.source.eligibility !== 'eligible' ||
      item.failedChecks.length > 0 ||
      item.unknownChecks.length > 0 ||
      item.violatedConstraints.length > 0 ||
      item.undeterminedConstraints.length > 0 ||
      item.missingEvidence.length > 0,
  )
  const unavailableReason = busy
    ? '검토 자료를 고정하고 있습니다.'
    : freezeReason || (!canFreeze ? '고정할 수 있는 최신 분석 결과를 확인하세요.' : null)
  const open = (id: string) => setSelected({ projectionHash: value.projectionHash, id })
  return (
    <div className={acp.surface} data-testid="supply-chain-comparison">
      <ScreenPanel title="같은 업무의 공급망 대안 비교">
        <p>
          {value.context.period.start.slice(0, 10)} ~ {value.context.period.end.slice(0, 10)} · 종료
          시점 제외 · {value.context.period.timeZone} · {value.context.currency} ·{' '}
          {costBasis[value.context.costBasis]}
        </p>
        {value.syntheticDependency && (
          <ScreenNotice title="합성 자료에 의존한 검토">
            회사 자료는 개발용 합성 근거입니다. 실제 계약·운영 적격·실현 성과와 구분합니다.
          </ScreenNotice>
        )}
        <section aria-label="현재 확인된 범위">
          <h3>현재 확인된 범위</h3>
          <p>
            {(['eligible', 'excluded', 'pending_validation'] as const)
              .map(
                (status) =>
                  `${eligibility[status]} ${value.rows.filter((row) => row.eligibility === status).length}개`,
              )
              .join(' · ')}
          </p>
          <p>
            같은 분석 조건에서 확인한 결과입니다. 구매 추천·투자 승인·실제 운영 적격을 뜻하지
            않습니다.
          </p>
          <p>
            비용 포함 범위가 다르면 총원가 순위로 비교하지 않습니다. 미확인 비용과 실제 0은
            구분합니다.
          </p>
        </section>
        <section aria-label="판단을 막는 조건">
          <h3>판단을 막는 조건</h3>
          {blocked.length > 0 ? (
            <ul>
              {blocked.map((item) => (
                <li key={item.source.alternativeRevisionId}>
                  <strong>{item.source.name}</strong>:{' '}
                  {[
                    ...item.failedChecks.map((check) => `${condition[check.condition]} 미충족`),
                    ...item.unknownChecks.map((check) => `${condition[check.condition]} 미확인`),
                    ...item.violatedConstraints.map(
                      (constraint) => `${constraintKind[constraint.kind]} 미충족`,
                    ),
                    ...item.undeterminedConstraints.map(
                      (constraint) => `${constraintKind[constraint.kind]} 미확인`,
                    ),
                    ...(item.missingEvidence.length > 0 ? ['동일 범위의 비용·결과 근거 확인'] : []),
                  ].join(' · ') || eligibility[item.source.eligibility]}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {value.rows.length === 0
                ? '저장된 대안이 없어 판단할 수 없습니다.'
                : '표시된 필수 조건에서 추가 차단 신호가 없습니다. 선택 전 현재 접근 권한과 조건을 다시 확인합니다.'}
            </p>
          )}
        </section>
        <section aria-label="다음 확인">
          <h3>다음 확인</h3>
          <p>대안별 조건과 근거를 확인하세요. 필수 미확인은 검토안에 그대로 남습니다.</p>
          {summary.items.map(({ source }) => (
            <ScreenAction
              key={source.alternativeRevisionId}
              onClick={() => open(source.alternativeRevisionId)}
            >
              {source.name} 조건과 근거 보기
            </ScreenAction>
          ))}
        </section>
        <ScreenTable
          label="같은 업무의 공급망 대안 비교"
          headings={[
            '대안·판정',
            '원가·포함 범위',
            '공동 결과·단가',
            '품질',
            'SLO',
            '능력·언어',
            '정책',
            '근거',
          ]}
        >
          {value.rows.map((row) => (
            <tr key={row.alternativeRevisionId}>
              <th scope="row">
                {row.name}
                <div>{eligibility[row.eligibility]}</div>
              </th>
              <td data-confirm="대안 원가">
                <CostValueCell cost={row.cost} />
                <div>{coverage[row.costCoverage]}</div>
                {row.providedCosts && (
                  <>
                    <div>
                      등록 제공원가:{' '}
                      {providedAmount(row.providedCosts.totalCost, row.providedCosts.currency)}
                    </div>
                    {row.providedCosts.valueStatus === 'partial' && (
                      <div>
                        확인된 부분합:{' '}
                        {providedAmount(
                          row.providedCosts.knownSubtotal,
                          row.providedCosts.currency,
                        )}
                      </div>
                    )}
                    <small>제공된 청구·선언 구성의 범위 · 전체 TCA와 구분</small>
                  </>
                )}
              </td>
              <td data-confirm="동일 모집단 공동 결과">
                {row.counts ? (
                  <div>
                    {formatScreenAmount(row.counts.jointPassed)}건 통과 /{' '}
                    {formatScreenAmount(row.counts.evaluated)}건 평가 · 누락{' '}
                    {row.counts.missing === null
                      ? '미확인'
                      : formatScreenAmount(row.counts.missing)}
                  </div>
                ) : (
                  <div>등록 결과 미확인</div>
                )}
                {row.unitCost ? (
                  <div>
                    {formatScreenAmount(row.unitCost.amount)} {row.unitCost.currency}/
                    {row.unitCost.unit === 'item' ? '건' : '요청'}
                  </div>
                ) : (
                  <div>동등 결과 단가 미확인</div>
                )}
                {row.providedCosts && (
                  <div>제공 범위 공동 단가: {providedUnitCost(row.providedCosts)}</div>
                )}
                {row.rank !== null && <div>동등 전체 원가 순위 {row.rank}</div>}
              </td>
              {(['quality', 'slo', 'capability', 'policy'] as const).map((axis) => (
                <td key={axis}>
                  {row.checks.some((check) => check.condition === axis)
                    ? row.checks
                        .filter((check) => check.condition === axis)
                        .map((check, i) => <div key={i}>{state[check.state]}</div>)
                    : '미확인'}
                </td>
              ))}
              <td>
                <ScreenAction onClick={() => open(row.alternativeRevisionId)}>
                  조건과 근거 보기
                </ScreenAction>
              </td>
            </tr>
          ))}
        </ScreenTable>
        {value.rows.length === 0 && (
          <p>저장된 대안이 없습니다. 공개 근거에서 후보를 선택해 대안 초안을 저장하세요.</p>
        )}
        {unavailableReason && <p id={freezeReasonId}>{unavailableReason}</p>}
        <button
          type="button"
          className={screenStyles.primary}
          disabled={!canFreeze || busy}
          aria-describedby={unavailableReason ? freezeReasonId : undefined}
          onClick={onFreeze}
        >
          {busy ? '검토안 고정 중' : '검토안 고정'}
        </button>
        <p>고정은 검토 자료를 저장합니다. 대안 선택·예산 승인·실제 적용은 별도입니다.</p>
      </ScreenPanel>
      {value.rows.some((row) => row.capacity.length > 0) && (
        <ScreenPanel title="수요를 처리할 공급 조건">
          <p>
            같은 대안의 등록 조건을 각각 표시합니다. 여러 조건이 남아 있으면 자동으로 하나를
            선택하지 않습니다.
          </p>
          <ScreenTable
            label="등록 공급 조건과 물리자원"
            headings={[
              '대안·처리 방식',
              '필요 복제본·물리 GPU',
              '청구 GPU·시간',
              '확보·부족',
              '전체 처리 기한·지연',
              '공통 장애 원인',
            ]}
          >
            {value.rows.flatMap((row) =>
              row.capacity.map((scenario) => (
                <tr key={scenario.scenarioId}>
                  <th scope="row">
                    {row.name}
                    <div>{supplyMode[scenario.evaluation.mode]}</div>
                  </th>
                  <td>
                    {scenario.evaluation.sizing.status === 'not_applicable' ? (
                      'GPU 자원 비적용'
                    ) : (
                      <>
                        {resourceValue(scenario.evaluation.sizing.requiredReplicas, '개 복제본')}
                        <div>
                          {resourceValue(
                            scenario.evaluation.sizing.requiredPhysicalChips,
                            '개 물리 GPU',
                          )}
                        </div>
                      </>
                    )}
                  </td>
                  <td>
                    {resourceValue(
                      scenario.evaluation.sizing.provisionedPhysicalChips,
                      '개 물리 GPU',
                    )}
                    <div>{resourceValue(scenario.evaluation.sizing.billableHours, '시간')}</div>
                  </td>
                  <td>
                    {scenario.evaluation.allocation.state === 'not_applicable' ? (
                      '물리 GPU 배부 비적용'
                    ) : (
                      <>
                        {resourceValue(
                          scenario.evaluation.allocation.allocatedPhysicalChips,
                          '개 확보',
                        )}
                        <div>
                          {resourceValue(
                            scenario.evaluation.allocation.shortfallPhysicalChips,
                            '개 부족',
                          )}
                        </div>
                      </>
                    )}
                  </td>
                  <td>
                    처리 기한{' '}
                    {scenario.evaluation.deadline.state === 'not_applicable'
                      ? '비적용'
                      : state[scenario.evaluation.deadline.state]}
                    <div>
                      기술 지연{' '}
                      {scenario.evaluation.technicalTailState === 'not_applicable'
                        ? '비적용'
                        : state[scenario.evaluation.technicalTailState]}
                    </div>
                  </td>
                  <td>
                    {scenario.evaluation.recovery.commonFailureDomains.length
                      ? scenario.evaluation.recovery.commonFailureDomains.join(' · ')
                      : '독립성 미확인'}
                  </td>
                </tr>
              )),
            )}
          </ScreenTable>
          <p>
            관측 처리량은 확인한 구성·모집단·기간에만 적용합니다. 공개 처리속도와 미확인 할당을 확보
            용량으로 표시하지 않습니다.
          </p>
        </ScreenPanel>
      )}
      {value.contractCash && (
        <ScreenPanel title="변경할 때 남는 지급과 기간 원가">
          <ScreenTable label="향후 지급과 기간 원가" headings={['비교 범위', '고정 금액']}>
            {(
              [
                ['유지 시 향후 지급', value.contractCash.futureCash.keep],
                ['변경 시 향후 지급', value.contractCash.futureCash.change],
                ['추가 현금 유출', value.contractCash.futureCash.incrementalOutflow],
                ['현금 절감', value.contractCash.futureCash.cashSavings],
              ] as const
            ).map(([label, cost]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>
                  {cost.status === 'unknown' && <div>{label} 미확인</div>}
                  <CostValueCell cost={cost} />
                </td>
              </tr>
            ))}
            <tr>
              <th scope="row">배부 기간 원가 변화</th>
              <td>
                {value.contractCash.allocatedPeriodCostChange ? (
                  <CostValueCell cost={value.contractCash.allocatedPeriodCostChange} />
                ) : (
                  '미확인'
                )}
              </td>
            </tr>
            {(
              [
                ['초기 지급', value.contractCash.paymentSubsets.initial],
                ['전환 지급', value.contractCash.paymentSubsets.transition],
                ['병행 운영 지급', value.contractCash.paymentSubsets.dual_operation],
              ] as const
            ).map(([label, cost]) => (
              <tr key={label}>
                <th scope="row">{label} · 향후 지급 내역에 포함</th>
                <td>
                  <CostValueCell cost={cost} />
                </td>
              </tr>
            ))}
          </ScreenTable>
          <p>초기·전환·병행 지급은 향후 지급의 부분집합이며 합계에 다시 더하지 않습니다.</p>
          <p>
            선택·지급 확인·적용 후 측정을 마치기 전의 검토 금액입니다. 실현 절감액으로 표시하지
            않습니다.
          </p>
        </ScreenPanel>
      )}
      {value.publicEvidence.length > 0 && (
        <ScreenPanel title="비교에 사용한 공개 근거">
          <ScreenTable
            label="고정 공개 지표와 적용 조건"
            headings={['출처·지표', '원값·구간', '측정·적용 조건', '고정 자료·허용 용도']}
          >
            {value.publicEvidence.map((evidence) => (
              <tr key={evidence.id}>
                <th scope="row">
                  {evidence.sourceKey}
                  <div>{evidence.metric}</div>
                </th>
                <td>
                  {evidence.value === null ? '값 미확인' : evidence.value + ' ' + evidence.unit}
                  <div>
                    {evidence.low !== null || evidence.high !== null
                      ? `${evidence.low ?? '미확인'} ~ ${evidence.high ?? '미확인'} ${evidence.unit}`
                      : '구간 미확인'}
                  </div>
                </td>
                <td>
                  {Object.entries(evidence.conditions).map(([key, field]) => (
                    <div key={key}>
                      {key}: {field}
                    </div>
                  ))}
                </td>
                <td>
                  {evidence.attribution}
                  <div>
                    {evidence.snapshotId} · {evidence.sourceRecordKey}
                  </div>
                  <div>{evidence.permittedUses.join(' · ') || '허용 용도 미확인'}</div>
                </td>
              </tr>
            ))}
          </ScreenTable>
          <p>공개 벤치마크는 업무 적격을 대신하지 않습니다. 회사 업무 결과와 함께 판단합니다.</p>
        </ScreenPanel>
      )}
      <details className={acp.disclosure}>
        <summary>원가와 결과를 그래프로 확인</summary>
        <div className={acp.content}>
          <figure aria-label="대안 원가와 포함 범위">
            <figcaption>같은 금액 축의 원가 · {value.context.currency}</figcaption>
            <div className={styles.bars}>
              {value.rows.map((row, i) => {
                const bar = bars.bars[i],
                  amount = money(row.cost)
                return (
                  <button
                    key={row.alternativeRevisionId}
                    type="button"
                    className={styles.costRow}
                    onClick={() => open(row.alternativeRevisionId)}
                  >
                    <strong>{row.name}</strong>
                    <span className={styles.plot} aria-hidden="true">
                      <span className={styles.zero} style={{ left: bars.zero + '%' }} />
                      {bar && (
                        <span
                          className={styles.bar}
                          data-partial={row.cost.status === 'unknown'}
                          style={{
                            left: bar.left + '%',
                            width: bar.isZero ? '2px' : bar.width + '%',
                          }}
                        />
                      )}
                    </span>
                    <span>
                      {amount
                        ? formatScreenAmount(amount.amount) + ' ' + amount.currency
                        : '비용 미확인'}{' '}
                      ·{' '}
                      {row.cost.status === 'unknown'
                        ? '확인된 부분합 · 전체 비용 미확인'
                        : coverage[row.costCoverage]}
                    </span>
                  </button>
                )
              })}
            </div>
          </figure>
          <ScreenTable
            label="등록 평가의 공동 합격률"
            headings={['대안', '품질·SLO 공동 합격률', '측정 범위']}
          >
            {value.rows.map((row) => (
              <tr key={row.alternativeRevisionId}>
                <th scope="row">{row.name}</th>
                <td>
                  {row.quality?.status === 'calculated'
                    ? decisionQualityChartPoint(row.quality.value)?.percentage + '%'
                    : '품질·SLO 미확인'}
                </td>
                <td>등록된 측정 범위 · 전모집단 보장과 구분</td>
              </tr>
            ))}
          </ScreenTable>
        </div>
      </details>
      {detail && (
        <SideDrawer title={detail.name + ' · 조건과 근거'} onClose={() => setSelected(null)}>
          <div className={acp.content}>
            <p>
              {eligibility[detail.eligibility]} · {coverage[detail.costCoverage]}
            </p>
            <CostValueCell cost={detail.cost} />
            <ul>
              {detail.checks.map((check, i) => (
                <li key={i}>
                  <strong>
                    {condition[check.condition]} {state[check.state]}
                  </strong>
                  <p>{check.reason}</p>
                  <small>
                    근거:{' '}
                    {check.basis === 'synthetic'
                      ? '합성 자료'
                      : check.basis === 'observed'
                        ? '관측'
                        : check.basis === 'documented'
                          ? '문서'
                          : '미확인'}
                  </small>
                </li>
              ))}
            </ul>
            <ul>
              {detail.requiredConstraints.map((constraint) => (
                <li key={constraint.constraintId}>
                  {constraint.required ? '필수' : '참고'} {constraintKind[constraint.kind]}{' '}
                  {constraintState[constraint.status]}
                </li>
              ))}
            </ul>
            {detail.providedCosts && (
              <ScreenPanel title="등록 제공원가">
                <p>
                  제공된 청구와 선언 구성만 포함합니다. 전체 TCA·전체 원가 순위·승인 원금과
                  구분합니다.
                </p>
                <p>
                  {detail.providedCosts.valueStatus === 'partial'
                    ? '제공 범위 일부 미확인'
                    : detail.providedCosts.valueStatus === 'calculated'
                      ? '제공 범위 원가 확인'
                      : '제공 범위 원가 미확인'}{' '}
                  · {costBasis[detail.providedCosts.costBasis]} ·{' '}
                  {detail.providedCosts.evidenceKind === 'synthetic'
                    ? '합성 자료'
                    : detail.providedCosts.evidenceKind === 'assumed'
                      ? '명시 가정'
                      : '관측 자료'}
                </p>
                <dl>
                  <dt>등록 제공원가</dt>
                  <dd>
                    {providedAmount(detail.providedCosts.totalCost, detail.providedCosts.currency)}
                  </dd>
                  <dt>확인된 부분합</dt>
                  <dd>
                    {providedAmount(
                      detail.providedCosts.knownSubtotal,
                      detail.providedCosts.currency,
                    )}
                  </dd>
                  <dt>제공 범위 공동 단가</dt>
                  <dd>{providedUnitCost(detail.providedCosts)}</dd>
                  <dt>직접 공동 분모</dt>
                  <dd>
                    {resourceValue(
                      detail.providedCosts.jointAccepted,
                      detail.providedCosts.context.unit === 'request' ? ' 요청' : ' 건',
                    )}
                  </dd>
                  <dt>분모 조건</dt>
                  <dd>
                    {detail.providedCosts.denominatorReason ??
                      '같은 집단의 직접 공동 결과와 전모집단 범위 확인'}
                  </dd>
                  <dt>원 통화 부분합</dt>
                  <dd>
                    {detail.providedCosts.nativeSubtotals.length
                      ? detail.providedCosts.nativeSubtotals
                          .map((subtotal) => providedAmount(subtotal.amount, subtotal.currency))
                          .join(' · ')
                      : '미확인'}
                  </dd>
                  <dt>청구 대사 차이</dt>
                  <dd>
                    {providedAmount(
                      detail.providedCosts.reconciliationDelta,
                      detail.providedCosts.currency,
                    )}
                  </dd>
                  <dt>집계·귀속 범위</dt>
                  <dd>
                    전체 유료 시도와 선언 구성의 제공 범위 ·{' '}
                    {detail.providedCosts.attribution === 'partial'
                      ? '상세 원인 일부 미확인'
                      : '상세 귀속 확인'}
                  </dd>
                  <dt>모집단·집단·구성·결과 정의</dt>
                  <dd className={screenStyles.hash}>
                    {detail.providedCosts.context.populationId} ·{' '}
                    {detail.providedCosts.context.cohortId} ·{' '}
                    {detail.providedCosts.context.configurationKey} ·{' '}
                    {detail.providedCosts.context.definitionKey}
                  </dd>
                  <dt>원가·분모 기간</dt>
                  <dd>
                    {detail.providedCosts.context.period.start} ~{' '}
                    {detail.providedCosts.context.period.end}
                    {' · '}
                    {detail.providedCosts.context.period.timeZone} · 종료 시점 제외
                  </dd>
                </dl>
                {detail.providedCosts.reasons.length > 0 && (
                  <ul>
                    {detail.providedCosts.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}
              </ScreenPanel>
            )}
            {detail.resultBinding && (
              <dl>
                <dt>등록 구성</dt>
                <dd>{detail.resultBinding.target.configurationKey}</dd>
                <dt>평가 집단</dt>
                <dd>{detail.resultBinding.target.cohortId}</dd>
                <dt>평가 pack·split·holdout</dt>
                <dd>
                  {detail.resultBinding.target.packRevisionId} ·{' '}
                  {detail.resultBinding.target.split ?? '미확인'} ·{' '}
                  {detail.resultBinding.target.holdout === null
                    ? '미확인'
                    : detail.resultBinding.target.holdout
                      ? 'holdout'
                      : '별도 holdout 아님'}
                </dd>
              </dl>
            )}
            <details>
              <summary>고정 참조와 재현 식별자</summary>
              <p>입력 근거: {value.sourceManifestHash}</p>
              <p>표·상세 projection: {value.projectionHash}</p>
              <ul>
                {detail.missingEvidence.map((missing) => (
                  <li key={missing}>{missing}</li>
                ))}
              </ul>
            </details>
          </div>
        </SideDrawer>
      )}
    </div>
  )
}
