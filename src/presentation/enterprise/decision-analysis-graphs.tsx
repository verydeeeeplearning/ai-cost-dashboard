'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { DecisionCostGraphsDto } from '@/application/enterprise/decision-cost-graphs'
import type { evaluateDecisionSensitivity } from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import type { DecisionMultiAxisSensitivityDocument } from '@/application/enterprise/dtos/decision-sensitivity-axes'
import { decisionCostChartBars } from '@/application/enterprise/mappers/decision-comparison-graphs'
import {
  analysisCostValue as costOf,
  decisionWaterfallChart,
  decisionSensitivityPlot,
} from '@/application/enterprise/mappers/decision-analysis-chart'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import { SideDrawer } from '@/presentation/components/side-drawer'
import { ScreenAction, ScreenPanel, ScreenTable, formatScreenAmount } from './screen-primitives'
import chart from '@/presentation/components/period-cost-chart.module.css'
import workspace from './decision-workspace.module.css'
import styles from './decision-analysis-graphs.module.css'

type SensitivityDocument =
  Awaited<ReturnType<typeof evaluateDecisionSensitivity>> | DecisionMultiAxisSensitivityDocument
type AnalysisKind = 'cost_graphs' | 'sensitivity'
export interface DecisionAnalysisGraphsProps {
  readonly display?: 'all' | 'trend_only'
  readonly costGraphs: DecisionCostGraphsDto | null
  readonly sensitivity: SensitivityDocument | null
  readonly job: {
    readonly id: string
    readonly status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
    readonly errorLabel?: string
  } | null
  readonly startAvailable: Readonly<Record<AnalysisKind, boolean>>
  readonly onStart: (kind: AnalysisKind) => void
  readonly onCheckAccess: () => Promise<void>
  readonly alternativeName: (id: string) => string
}
type Detail = {
  readonly title: string
  readonly body: ReactNode
  readonly document: { fingerprint: string; engineArtifactHash: string; inputManifestHash: string }
  readonly pointHash?: string
}
const factorNames = {
  throughput: '처리량',
  model_mix: '모델 구성',
  retry: '재시도',
  cache: '캐시',
} as const
const kindNames = { observed: '관측', forecast: '전망', budget: '예산' } as const
const representationNames = {
  reported_cost: '보고 비용',
  invoiced_cost: '청구',
  usage_estimate: '사용량 추정',
  forecast: '',
  budget: '',
} as const
function zonedDate(iso: string, timeZone: string, includeTime = false) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(includeTime
      ? { hour: '2-digit' as const, minute: '2-digit' as const, hourCycle: 'h23' as const }
      : {}),
  }).format(new Date(iso))
}
const rawAmount = (cost: EnterpriseCostValueDto) =>
  cost.status === 'calculated'
    ? cost.value
    : cost.status === 'unknown'
      ? cost.knownPartial
      : undefined
function Amount({ cost, id }: { readonly cost: EnterpriseCostValueDto; readonly id?: string }) {
  const money = rawAmount(cost)
  return (
    <span className={styles.amount} id={id}>
      {cost.status !== 'calculated' && (
        <CostValueCell cost={cost} compact reasonLabel="전체 금액을 확인하지 못했습니다." />
      )}
      {money ? (
        <span>
          {formatScreenAmount(money.amount)} {money.currency}
        </span>
      ) : (
        <span>{cost.status === 'not_applicable' ? '비용 적용 불가' : '비용 미확인'}</span>
      )}
      {cost.status === 'unknown' && money && <small>확인된 부분 · 전체 비용 미확인</small>}
    </span>
  )
}
function Figure({
  label,
  children,
}: {
  readonly label: string
  readonly children: (table: boolean) => ReactNode
}) {
  const [table, setTable] = useState(false)
  return (
    <figure className={chart.figure}>
      <figcaption className={chart.caption}>
        <span role="group" aria-label={`${label} 표시 방식`} className={chart.toggle}>
          {[false, true].map((value) => (
            <button
              type="button"
              className={chart.toggleButton}
              key={String(value)}
              aria-pressed={table === value}
              onClick={() => setTable(value)}
            >
              {value ? '표로 보기' : '그래프로 보기'}
            </button>
          ))}
        </span>
      </figcaption>
      <p>
        점이 가깝거나 겹쳐 원하는 근거를 누르기 어려우면 표로 보기를 선택하세요. 대안과 조건을
        확인한 뒤 해당 행의 근거 보기로 정확한 자료를 엽니다.
      </p>
      {children(table)}
    </figure>
  )
}
function Pins({
  pins,
}: {
  readonly pins: readonly DecisionCostGraphsDto['inputManifest']['pins'][number][]
}) {
  return (
    <details>
      <summary>고정 원천 참조</summary>
      <ul>
        {pins.map((pin) => (
          <li key={`${pin.kind}:${pin.id}`}>
            <span>{pin.id}</span>
            <br />
            <span>{pin.payloadHash}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}
/** 대상이 바뀌면 열린 근거와 이전 접근 검사 응답도 버립니다. */
export function DecisionAnalysisGraphs(props: DecisionAnalysisGraphsProps) {
  return (
    <AnalysisTarget
      key={[
        props.job?.id,
        props.costGraphs?.fingerprint,
        props.sensitivity?.fingerprint,
        props.display ?? 'all',
      ].join(':')}
      {...props}
    />
  )
}
function AnalysisTarget({
  costGraphs,
  sensitivity,
  job,
  startAvailable,
  onStart,
  onCheckAccess,
  alternativeName,
  display = 'all',
}: DecisionAnalysisGraphsProps) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [checking, setChecking] = useState(false),
    [message, setMessage] = useState('')
  const active = useRef(true),
    request = useRef(0)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const open = async (value: Detail) => {
    const current = ++request.current
    setChecking(true)
    setMessage('')
    setDetail(null)
    try {
      await onCheckAccess()
      if (active.current && request.current === current) setDetail(value)
    } catch {
      if (active.current && request.current === current)
        setMessage(
          '현재 근거 접근을 확인하지 못했습니다. 자료를 다시 조회한 뒤 근거를 열어 주세요.',
        )
    } finally {
      if (active.current && request.current === current) setChecking(false)
    }
  }
  const busy = job?.status === 'queued' || job?.status === 'running'
  return (
    <div className={styles.analysis}>
      {display === 'all' && (
        <ScreenPanel title="분석 상태">
          {job && (
            <p role={job.status === 'failed' ? 'alert' : 'status'}>
              {job.status === 'queued'
                ? '고정 자료의 분석을 대기하고 있습니다.'
                : job.status === 'running'
                  ? '고정 자료로 비용과 전환 조건을 계산하고 있습니다.'
                  : job.status === 'completed'
                    ? '분석 작업이 완료됐습니다.'
                    : job.status === 'cancelled'
                      ? '분석 작업이 취소됐습니다. 현재 자료로 다시 요청할 수 있습니다.'
                      : (job.errorLabel ??
                        '분석을 완료하지 못했습니다. 현재 자료로 다시 요청할 수 있습니다.')}
            </p>
          )}
          {!costGraphs && !sensitivity && (
            <p>
              아직 제공되는 고정 분석이 없습니다. 수집된 자료로 분석을 요청하면 비용 추이·변화
              요인과 지원되는 전환 조건을 확인할 수 있습니다.
            </p>
          )}
          <div className={styles.actions}>
            <ScreenAction
              unavailable={busy || !startAvailable.cost_graphs}
              unavailableReason={
                busy
                  ? '고정 자료의 분석이 진행 중입니다.'
                  : '이 안건에 사용할 고정 비용 자료가 없습니다.'
              }
              onClick={() => onStart('cost_graphs')}
            >
              비용 추이·변화 분석
            </ScreenAction>
            <ScreenAction
              unavailable={busy || !startAvailable.sensitivity}
              unavailableReason={
                busy
                  ? '고정 자료의 분석이 진행 중입니다.'
                  : '이 안건의 수요별 비용 모델이 연결되지 않았습니다.'
              }
              onClick={() => onStart('sensitivity')}
            >
              수요 전환 조건 분석
            </ScreenAction>
          </div>
          <p>
            수집 자료와 고정 가정을 사용합니다. 원천 금액이나 식별자를 다시 입력할 필요가 없습니다.
          </p>
        </ScreenPanel>
      )}
      {checking && <p role="status">근거를 열기 전에 현재 접근 권한을 확인하고 있습니다.</p>}
      {message && <p role="alert">{message}</p>}
      {costGraphs ? (
        <>
          <TrendGraph document={costGraphs} onDetails={(value) => void open(value)} />
          {display === 'all' && (
            <WaterfallGraph document={costGraphs} onDetails={(value) => void open(value)} />
          )}
        </>
      ) : (
        <ScreenPanel title="비용 추이·변화 자료 대기">
          <p>현재 안건에 연결된 고정 비용 분석이 없습니다.</p>
        </ScreenPanel>
      )}
      {display === 'all' &&
        (sensitivity ? (
          <SensitivityGraph
            document={sensitivity}
            alternativeName={alternativeName}
            onDetails={(value) => void open(value)}
          />
        ) : (
          <ScreenPanel title="전환 조건 자료 대기">
            <p>현재 안건에 사용할 수요별 비용 모델과 고정 분석이 필요합니다.</p>
          </ScreenPanel>
        ))}
      {detail && (
        <SideDrawer
          title={detail.title}
          onClose={() => {
            request.current++
            setDetail(null)
          }}
        >
          <div className={styles.detail}>
            {detail.body}
            <details>
              <summary>고정 분석 식별 정보</summary>
              <dl>
                <dt>분석 지문</dt>
                <dd>{detail.document.fingerprint}</dd>
                <dt>분석 엔진 아티팩트</dt>
                <dd>{detail.document.engineArtifactHash}</dd>
                <dt>입력 지문</dt>
                <dd>{detail.document.inputManifestHash}</dd>
                {detail.pointHash && (
                  <>
                    <dt>지점 입력 지문</dt>
                    <dd>{detail.pointHash}</dd>
                  </>
                )}
              </dl>
            </details>
          </div>
        </SideDrawer>
      )}
    </div>
  )
}
function TrendGraph({
  document,
  onDetails,
}: {
  readonly document: DecisionCostGraphsDto
  readonly onDetails: (detail: Detail) => void
}) {
  const descriptionId = useId()
  const points = document.result.trend,
    costs = points.map((p) =>
      p.kind === 'observed' && p.dataThrough === null
        ? costOf(null, p.knownPartial ?? p.amount, p.currency)
        : costOf(p.amount, p.knownPartial, p.currency),
    ),
    { bars, zero, signed } = decisionCostChartBars(costs)
  const label = (point: (typeof points)[number]) =>
    `${kindNames[point.kind]}${representationNames[point.representation] ? ` ${representationNames[point.representation]}` : ''}`
  const details = (index: number) => {
    const p = points[index]!
    onDetails({
      title: `${label(p)} 비용 근거`,
      document,
      body: (
        <>
          <Amount cost={costs[index]!} />
          <p>
            {zonedDate(p.coveredPeriod.start, p.coveredPeriod.timeZone, true)} ~{' '}
            {zonedDate(p.coveredPeriod.end, p.coveredPeriod.timeZone, true)} · 종료 시점 제외 ·{' '}
            {p.coveredPeriod.timeZone === 'Asia/Seoul' ? '서울 시간' : p.coveredPeriod.timeZone}
          </p>
          <p>
            {p.dataThrough
              ? `고정 자료 기준 시각: ${zonedDate(p.dataThrough, p.coveredPeriod.timeZone, true)}`
              : p.kind === 'observed'
                ? '관측 기준 시각이 없어 확인된 부분으로만 표시합니다.'
                : '전망·예산은 관측 실적과 구분합니다.'}
          </p>
          <details>
            <summary>고정 시각 원값</summary>
            <dl>
              <dt>적용 시작</dt>
              <dd>{p.coveredPeriod.start}</dd>
              <dt>적용 종료</dt>
              <dd>{p.coveredPeriod.end}</dd>
              <dt>시간대</dt>
              <dd>{p.coveredPeriod.timeZone}</dd>
              {p.dataThrough && (
                <>
                  <dt>고정 자료 기준 시각</dt>
                  <dd>{p.dataThrough}</dd>
                </>
              )}
            </dl>
          </details>
          <Pins pins={p.pins} />
        </>
      ),
    })
  }
  return (
    <section>
      <ScreenPanel title="비용 추이">
        <p>관측·전망·예산을 합산하지 않습니다. 점선 막대는 확인된 부분이며 전체 비용이 아닙니다.</p>
        {points.length ? (
          <Figure label="비용 추이">
            {(table) =>
              table ? (
                <ScreenTable
                  label="비용 추이 표"
                  headings={['구분', '적용 구간', '고정 비용', '근거']}
                >
                  {points.map((p, i) => (
                    <tr key={p.key}>
                      <th scope="row">{label(p)}</th>
                      <td>
                        {zonedDate(p.coveredPeriod.start, p.coveredPeriod.timeZone)} ~{' '}
                        {zonedDate(p.coveredPeriod.end, p.coveredPeriod.timeZone)}
                        {p.partialPeriod && ' · 부분 기간'}
                      </td>
                      <td>
                        <Amount cost={costs[i]!} />
                      </td>
                      <td>
                        <ScreenAction onClick={() => details(i)}>근거 보기</ScreenAction>
                      </td>
                    </tr>
                  ))}
                </ScreenTable>
              ) : (
                <div className={workspace.bars}>
                  {points.map((p, i) => (
                    <button
                      className={workspace.costRow}
                      type="button"
                      key={p.key}
                      data-point={p.key}
                      aria-label={`${label(p)} 비용 근거`}
                      aria-describedby={`${descriptionId}-${i}`}
                      onClick={() => details(i)}
                    >
                      <span className={workspace.rowTitle}>
                        {label(p)} · {zonedDate(p.coveredPeriod.start, p.coveredPeriod.timeZone)} ~{' '}
                        {zonedDate(p.coveredPeriod.end, p.coveredPeriod.timeZone)}
                        {p.partialPeriod && <small>부분 기간</small>}
                        {p.kind === 'observed' && p.dataThrough === null && (
                          <small>관측 기준 시각 미확인</small>
                        )}
                      </span>
                      <span className={workspace.plot} aria-hidden="true">
                        <span className={workspace.zero} style={{ left: `${zero}%` }} />
                        {bars[i] && (
                          <span
                            data-bar
                            data-zero={bars[i]!.isZero}
                            data-partial={costs[i]!.status === 'unknown'}
                            className={workspace.bar}
                            style={{
                              left: `${bars[i]!.left}%`,
                              width: bars[i]!.isZero ? '2px' : `${bars[i]!.width}%`,
                            }}
                          />
                        )}
                      </span>
                      <Amount cost={costs[i]!} id={`${descriptionId}-${i}`} />
                    </button>
                  ))}
                  <p className={workspace.axis}>
                    {signed ? '음수 ← 0 → 양수' : '0에서 시작하는 동일 금액 축'} ·{' '}
                    {document.result.afterBasis.currency}
                  </p>
                </div>
              )
            }
          </Figure>
        ) : (
          <p>고정 분석에 기간별 관측·전망·예산 지점이 없습니다.</p>
        )}
      </ScreenPanel>
    </section>
  )
}
type WaterfallRow = ReturnType<typeof decisionWaterfallChart>['rows'][number] & {
  label: string
  note?: string
}
function WaterfallGraph({
  document,
  onDetails,
}: {
  readonly document: DecisionCostGraphsDto
  readonly onDetails: (value: Detail) => void
}) {
  const descriptionId = useId()
  const conditionalModel = document.inputManifest.waterfall.groups.some(
    (group) => group.key === 'fixed-model-api',
  )
  const modelExplanation =
    '고정 모델과 공개 단가에 처리량·모델 구성·재시도를 차례로 대입한 조건부 계산입니다. 관측된 실제 원인을 뜻하지 않습니다. 시작·종료 비용은 원래 TCA를 유지하며, 캐시와 설명하지 못한 차이는 미설명 차이에 남깁니다.'
  const value = document.result.waterfall,
    model = decisionWaterfallChart(document)
  const rows: WaterfallRow[] = model.rows.map((row) => ({
    ...row,
    label:
      row.key === 'opening'
        ? '시작 비용'
        : row.key === 'closing'
          ? '종료 비용'
          : row.key === 'residual'
            ? '미설명 차이'
            : factorNames[row.key as keyof typeof factorNames],
    note:
      row.reason === 'already_included'
        ? '다른 요인에 이미 포함 · 중복 계산하지 않음'
        : row.reason === 'unconfirmed'
          ? '확인되지 않은 변화는 미설명 차이에 남습니다.'
          : undefined,
  }))
  const details = (row: WaterfallRow) =>
    onDetails({
      title: `${row.label} 근거`,
      document,
      body: (
        <>
          <Amount cost={row.cost} />
          {row.note && <p>{row.note}</p>}
          <p>고정 순서에 따른 비용 차이 설명이며 검증된 인과 효과가 아닙니다.</p>
          {conditionalModel && <p>{modelExplanation}</p>}
          <p>적용 순서: 처리량 → 모델 구성 → 재시도 → 캐시</p>
          <Pins pins={row.pins} />
        </>
      ),
    })
  return (
    <section>
      <ScreenPanel title="비용 변화 요인">
        {document.result.comparisonRestriction && (
          <p role="note">비교 범위가 달라 비용 변화 요인을 비교할 수 없습니다.</p>
        )}
        <p>
          고정 순서로 설명한 변화이며 검증된 인과 효과가 아닙니다. 확인하지 못한 변화는 미설명
          차이로 남습니다.
        </p>
        {conditionalModel && <p role="note">{modelExplanation}</p>}
        {!value.comparisonAvailable && (
          <p>
            전체 총액이 확인되지 않아 미설명 차이를 계산할 수 없습니다. 알려진 부분을 전체 누적
            비용으로 읽지 않습니다.
          </p>
        )}
        <Figure label="비용 변화 요인">
          {(table) =>
            table ? (
              <ScreenTable
                label="비용 변화 요인 표"
                headings={['요인', '고정 금액', '확인 범위', '근거']}
              >
                {rows.map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{r.label}</th>
                    <td>
                      <Amount cost={r.cost} />
                    </td>
                    <td>
                      {r.note ??
                        (r.key === 'residual'
                          ? '귀속하지 않은 차이'
                          : conditionalModel && !['opening', 'closing'].includes(r.key)
                            ? '고정 모델의 조건부 대입'
                            : '고정 비용 범위')}
                    </td>
                    <td>
                      <ScreenAction onClick={() => details(r)}>근거 보기</ScreenAction>
                    </td>
                  </tr>
                ))}
              </ScreenTable>
            ) : (
              <div className={workspace.bars}>
                {rows.map((r) => (
                  <button
                    className={workspace.costRow}
                    data-point={r.key}
                    key={r.key}
                    type="button"
                    aria-label={`${r.label} 근거`}
                    aria-describedby={`${descriptionId}-${r.key}${r.note ? ` ${descriptionId}-${r.key}-note` : ''}`}
                    onClick={() => details(r)}
                  >
                    <span className={workspace.rowTitle}>{r.label}</span>
                    <span className={workspace.plot} aria-hidden="true">
                      <span className={workspace.zero} style={{ left: `${model.zero}%` }} />
                      {r.bar && (
                        <span
                          className={workspace.bar}
                          data-bar
                          data-partial={r.cost.status === 'unknown'}
                          data-zero={r.bar.isZero}
                          style={{
                            left: `${r.bar.left}%`,
                            width: r.bar.isZero ? '2px' : `${r.bar.width}%`,
                          }}
                        />
                      )}
                    </span>
                    <Amount cost={r.cost} id={`${descriptionId}-${r.key}`} />
                    {r.note && <small id={`${descriptionId}-${r.key}-note`}>{r.note}</small>}
                  </button>
                ))}
              </div>
            )
          }
        </Figure>
      </ScreenPanel>
    </section>
  )
}
function SensitivityGraph({
  document,
  alternativeName,
  onDetails,
}: {
  readonly document: SensitivityDocument
  readonly alternativeName: (id: string) => string
  readonly onDetails: (value: Detail) => void
}) {
  const descriptionId = useId()
  const multiAxis =
    document.format === 'ai-cost-dashboard/decision-multi-axis-sensitivity' ? document : null
  const axisLabel = multiAxis?.result.axisLabel ?? '수요'
  const axisUnit =
    multiAxis?.result.axisUnit ?? document.inputManifest.sourceManifest.model.axisUnit
  const discrete = multiAxis?.inputManifest.axis.axis === 'assumption_scenarios'
  const pointLabel = (value: string) =>
    discrete
      ? (multiAxis.result.scenarios.find((s) => s.pointValue === value)?.label ?? '시나리오 미확인')
      : formatScreenAmount(value)
  const { points, pairs } = document.result,
    currency = document.inputManifest.policy.currency,
    plot = decisionSensitivityPlot(document)
  const details = (index: number, alternativeId: string) => {
    const point = points[index]!,
      alternative = point.alternatives.find((a) => a.id === alternativeId)!
    onDetails({
      title: `${alternativeName(alternativeId)} · ${axisLabel} ${pointLabel(point.value)} 근거`,
      document,
      pointHash: point.inputManifestHash,
      body: (
        <>
          <Amount cost={alternative.cost} />
          <p>
            {axisLabel} 원값: {discrete ? pointLabel(point.value) : point.value} · {axisUnit}
          </p>
          <p>
            {point.kind === 'boundary_limit'
              ? '경계 한계값이며 실제 적용한 시나리오 값과 구분합니다.'
              : '같은 고정 경제 계산기의 실제 시나리오 지점입니다.'}
          </p>
          <p>직접비의 조건부 비교입니다. 전체 TCA·품질 통과·구매 추천을 확정하지 않습니다.</p>
          <details>
            <summary>고정 구간과 정책</summary>
            <p>구간: {point.segmentId ?? '유효 범위 밖'}</p>
            <p>정책: {point.inputManifest.policy.id}</p>
            <p>정책 지문: {point.inputManifest.policy.contentHash}</p>
            <p>원천 입력 지문: {point.inputManifest.fixedInputManifestHash}</p>
            {point.inputManifest.format === 'decision-multi-axis-point/1' ? (
              <>
                <p>수요 원값: {point.inputManifest.values.demand}</p>
                <p>임금 배율 원값: {point.inputManifest.values.wageMultiplier}</p>
                <p>USD 환율 원값: {point.inputManifest.values.usdFxRate ?? '변경 가정 없음'}</p>
                <p>
                  GPU 활용률 원값: {point.inputManifest.values.gpuUtilization ?? '변경 가정 없음'}
                </p>
              </>
            ) : (
              <p>환율 원값: {point.inputManifest.values.fx}</p>
            )}
          </details>
        </>
      ),
    })
  }
  const alternativeIds = document.inputManifest.policy.alternativeIds
  return (
    <section>
      <ScreenPanel title={`${axisLabel}별 전환 조건`}>
        <p>
          직접비의 조건부 비교입니다. 전체 TCA·품질 통과·구매 추천을 확정하지 않습니다. 구간
          경계에서 선을 연결하지 않습니다.
        </p>
        {multiAxis && (
          <p>
            회사에서 고정한 시나리오 범위입니다. 확률이나 신뢰구간이 아닙니다.
            {discrete && ' 허용된 가정 조합만 비교하며 조합 사이의 값을 추정하지 않습니다.'}
          </p>
        )}
        <ul className={chart.legend}>
          {alternativeIds.map((id, i) => (
            <li key={id}>
              <span
                className={chart.swatch}
                style={{ background: `var(--series-${(i % 5) + 1})` }}
                aria-hidden="true"
              />
              {alternativeName(id)}
            </li>
          ))}
        </ul>
        <Figure label={`${axisLabel}별 전환 조건`}>
          {(table) =>
            table ? (
              <ScreenTable
                label={`${axisLabel}별 고정 비용 표`}
                headings={[axisLabel, '대안', '고정 비용', '적용 범위', '근거']}
              >
                {points.map((p, index) =>
                  p.alternatives.map((a) => (
                    <tr key={`${index}:${a.id}`}>
                      <th scope="row">{pointLabel(p.value)}</th>
                      <td>{alternativeName(a.id)}</td>
                      <td>
                        <Amount cost={a.cost} />
                      </td>
                      <td>
                        {p.segmentId === null
                          ? '유효 범위 밖'
                          : p.kind === 'boundary_limit'
                            ? '경계 한계값 · 실제 적용값 아님'
                            : '실제 계산 지점'}
                        {a.capacity === 'violated' && ' · 용량 초과'}
                        {a.capacity === 'unknown' && ' · 용량 미확인'}
                      </td>
                      <td>
                        <ScreenAction onClick={() => details(index, a.id)}>근거 보기</ScreenAction>
                      </td>
                    </tr>
                  )),
                )}
              </ScreenTable>
            ) : (
              <div
                className={styles.plotScroll}
                tabIndex={0}
                role="region"
                aria-label={`${axisLabel}별 고정 비용 곡선 가로 스크롤`}
              >
                <svg
                  className={`${chart.svg} ${styles.curve}`}
                  viewBox="0 0 700 300"
                  role="group"
                  aria-label={`${axisLabel}별 고정 비용 곡선`}
                >
                  <line x1="60" x2="640" y1={plot.zeroY} y2={plot.zeroY} className={chart.grid} />
                  <text x="10" y={plot.zeroY - 6}>
                    0 {currency}
                  </text>
                  {!discrete &&
                    plot.curves.map((curve) => (
                      <polyline
                        key={curve.key}
                        data-segment={curve.segmentId}
                        data-alternative={curve.alternativeId}
                        points={curve.coordinates}
                        fill="none"
                        stroke={`var(--series-${(curve.seriesIndex % 5) + 1})`}
                        strokeWidth="2"
                      />
                    ))}
                  {plot.dots.map((dot) => (
                    <g
                      key={`${dot.pointIndex}:${dot.alternativeId}`}
                      className={styles.point}
                      data-point-kind={dot.kind}
                      data-value={dot.value}
                      role="button"
                      tabIndex={0}
                      aria-label={`${alternativeName(dot.alternativeId)} ${axisLabel} ${pointLabel(dot.value)} 비용 근거`}
                      aria-describedby={`${descriptionId}-${dot.pointIndex}-${dot.alternativeIndex}`}
                      onClick={() => details(dot.pointIndex, dot.alternativeId)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          details(dot.pointIndex, dot.alternativeId)
                        }
                      }}
                    >
                      <desc id={`${descriptionId}-${dot.pointIndex}-${dot.alternativeIndex}`}>
                        {formatScreenAmount(dot.amount)} {currency}
                        {dot.kind === 'boundary_limit' ? ' · 경계 한계값 · 실제 적용값 아님' : ''}
                      </desc>
                      <circle
                        cx={dot.x}
                        cy={dot.y}
                        r="4"
                        fill={
                          dot.kind === 'boundary_limit'
                            ? 'var(--surface)'
                            : `var(--series-${(dot.alternativeIndex % 5) + 1})`
                        }
                        stroke={`var(--series-${(dot.alternativeIndex % 5) + 1})`}
                        strokeWidth="2"
                      />
                      <title>
                        {formatScreenAmount(dot.amount)} {currency}
                        {dot.kind === 'boundary_limit' ? ' · 경계 한계값' : ''}
                      </title>
                    </g>
                  ))}
                  <text x="60" y="282">
                    {pointLabel(plot.minDemand)}
                  </text>
                  <text x="640" y="282" textAnchor="end">
                    {pointLabel(plot.maxDemand)}
                  </text>
                </svg>
              </div>
            )
          }
        </Figure>
        <p>
          가로축은 {multiAxis ? `${axisLabel} (${axisUnit})` : '월 수요'}, 세로축은 {currency}
          입니다. 빈 원은 경계 한계값입니다. 미확인 금액은 0점으로 그리지 않습니다.
        </p>
        <ul className={styles.events}>
          {pairs.map((pair) => (
            <li key={pair.alternativeId}>
              <strong>{alternativeName(pair.alternativeId)}</strong>
              <span>
                {pair.status === 'none'
                  ? '유효 범위에 확인한 교차 없음'
                  : pair.status === 'undetermined'
                    ? '계산하지 못한 구간이 있어 전환 조건 미확인'
                    : pair.status === 'contact'
                      ? '비용 접점 확인'
                      : pair.status === 'coincident'
                        ? '비용 일치 구간 확인'
                        : pair.status === 'multiple_crossings'
                          ? '여러 비용 교차 구간 확인'
                          : pair.status === 'switch_only'
                            ? '증설 등 불연속에 따른 우위 전환'
                            : '비용 교차 구간 확인'}
              </span>
              {pair.events.map((event, i) => (
                <span key={i}>
                  {event.kind === 'discontinuous_switch'
                    ? '구간 경계의 우위 전환'
                    : event.kind === 'contact'
                      ? '접점'
                      : event.kind === 'coincident_interval'
                        ? '일치 구간'
                        : '비용 교차 구간'}
                  : {formatScreenAmount(event.lower)} ~ {formatScreenAmount(event.upper)}
                </span>
              ))}
            </li>
          ))}
        </ul>
      </ScreenPanel>
    </section>
  )
}
