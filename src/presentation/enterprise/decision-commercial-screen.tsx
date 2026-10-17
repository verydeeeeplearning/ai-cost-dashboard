'use client'
import type { DecisionCommercialPlanView } from '@/application/enterprise/dtos/decision-commercial-plan'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
  formatScreenAmount,
} from './screen-primitives'
import styles from './screens.module.css'
import { compactNumber, formatPercent } from '@/presentation/view-models/format'

const units = {
  conversation: '대화',
  action: '작업',
  credit: '크레딧',
  account: '계정',
  effective_completion: '유효 완료',
} as const
const priceBases = {
  user_assumption: '사용자 가정',
  customer_evidence: '고객 근거',
  public_competitor: '공개 경쟁 가격',
} as const
const reasons: Record<string, string> = {
  REVENUE_MISSING: '아직 고정한 매출 자료가 없습니다.',
  SUPPORT_COST_UNKNOWN: '지원 원가가 확인되지 않았습니다.',
  UNIT_MAPPING_UNKNOWN: '청구 단위와 완료 결과의 변환 기준이 필요합니다.',
  DEMAND_OR_PRICE_UNKNOWN: '수요 또는 가격 가정이 필요합니다.',
  WILLINGNESS_TO_PAY_UNKNOWN: '공개 경쟁 가격만으로 구매 의사를 확인할 수 없습니다.',
  QUALITY_UNKNOWN: '품질 가정이 필요합니다.',
  COST_INCOMPLETE: '전체 원가가 확인되지 않았습니다.',
  REVENUE_PERIOD_MISMATCH: '매출과 상품의 기간이 다릅니다.',
  REVENUE_PARTIAL: '매출 자료가 일부만 도착했습니다.',
  REVENUE_BASIS_MISMATCH: '매출의 단위·통화·인식 기준이 다릅니다.',
  SYNTHETIC_REVENUE_BINDING_MISSING: '거래 자료를 저장하려면 서버 설정이 필요합니다.',
  PLAN_NOT_CURRENT: '상품의 새 개정이 있습니다.',
  FORBIDDEN: '이 조직의 자료 저장 권한이 필요합니다.',
  EVIDENCE_ACCESS_REVOKED: '원천 자료의 현재 이용 권한을 확인해야 합니다.',
  SYNTHETIC_FEED_UNAVAILABLE: '거래 자료를 저장하려면 서버 설정이 필요합니다.',
  STALE_REVISION: '더 최근의 고정 자료가 있습니다. 현재 자료를 선택해 주세요.',
}
const reason = (code: string | null) =>
  code
    ? (reasons[code] ?? '현재 자료의 범위와 이용 조건을 확인해야 합니다.')
    : '현재 저장 조건을 확인해야 합니다.'
const date = (value: string, zone: string) =>
  new Intl.DateTimeFormat('ko-KR', {
    timeZone: zone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))

function DataTable({
  caption,
  headings,
  rows,
}: {
  caption: string
  headings: string[]
  rows: string[][]
}) {
  return (
    <ScreenTable label={caption} headings={headings}>
      {rows.map((row, index) => (
        <tr key={index}>
          {row.map((cell, column) =>
            column === 0 ? (
              <th scope="row" key={column}>
                {cell}
              </th>
            ) : (
              <td key={column}>{cell}</td>
            ),
          )}
        </tr>
      ))}
    </ScreenTable>
  )
}
const money = (amount: string, currency: string) => `${formatScreenAmount(amount)} ${currency}`
export function DecisionCommercialScreen({
  view,
  onRefresh,
  busy = false,
}: {
  readonly view: DecisionCommercialPlanView
  readonly onRefresh?: (key: 'standard' | 'refund') => void
  readonly busy?: boolean
}) {
  if (view.scope.dataMode !== 'demo')
    return (
      <ScreenNotice title="실제 고객 매출 연결 보류">
        현재 상품 자료는 예시 입력 범위에서 조회합니다.
      </ScreenNotice>
    )
  const plan = view.plan.revision,
    fields = plan.fields,
    result = view.preview.result
  const points = view.sensitivity.map((row) =>
    'amount' in row.contribution ? Number(row.contribution.amount) : NaN,
  )
  const min = Math.min(...points),
    max = Math.max(...points)
  const exactAmounts = new Set(
    view.sensitivity.map((row) => ('amount' in row.contribution ? row.contribution.amount : null)),
  )
  const graph =
    points.every((value) => Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) &&
    Number.isFinite(max - min) &&
    exactAmounts.size === new Set(points).size
  const revenue = view.preview.revenue
  const plotY = (value: number) => (max === min ? 90 : 150 - ((value - min) / (max - min)) * 110)
  return (
    <div className={styles.stack}>
      <ScreenNotice title="상품 경제성 검토">
        가격·수요·품질·원가는 고정 상품 가정입니다. 거래·환불 가정은 별도 자료이며 실제 고객
        매출·재무 승인·지급이 아닙니다. 내부 업무의 결정 흐름에는 매출 자료가 필수 조건이 아닙니다.
      </ScreenNotice>
      <ScreenPanel title="고정 상품 조건과 공급 참조">
        <p>
          {date(fields.period.start, fields.period.timeZone)} ~{' '}
          {date(fields.period.end, fields.period.timeZone)} · {fields.period.timeZone} · 원통화{' '}
          {fields.currency}
        </p>
        <p>
          청구단위 {units[fields.unit]} · 단위 가격{' '}
          {fields.price === null ? '미확인' : money(fields.price, fields.currency)} · 가격 기준{' '}
          {priceBases[fields.priceBasis]}
        </p>
        <p>
          포함량 {fields.includedUnits} · 한도 {fields.unitLimit ?? '미설정'} · 지원비{' '}
          {fields.supportCost === null
            ? fields.cost.supportIncluded
              ? '고정 원가에 포함'
              : '미확인'
            : money(fields.supportCost, fields.currency)}{' '}
          · 환불 가정 {money(fields.refund, fields.currency)} · 품질 비율{' '}
          {fields.qualityRate === null ? '미확인' : formatPercent(fields.qualityRate)}
        </p>
        <p>
          {fields.providerInput
            ? '고정 공급 자료 사용 · 공급 부분합은 전체 원가를 대신하지 않습니다.'
            : '공급입력 미연결 · 저장한 상품 원가 가정입니다.'}
        </p>
        <details>
          <summary>상품 가정의 고정 근거</summary>
          <p>상품 개정: {plan.id}</p>
          <p>자료 해시: {plan.payloadHash}</p>
          {fields.providerInput && <p>공급 자료: {fields.providerInput.inputId}</p>}
          <p>정확한 품질 가정 비율: {fields.qualityRate ?? '미확인'}</p>
        </details>
        {view.plan.currentRevisionId !== plan.id && (
          <p role="status">과거 고정 상품입니다. 현재 개정의 거래 자료로 자동 바꾸지 않습니다.</p>
        )}
      </ScreenPanel>
      <ScreenPanel title="가정 단위 원가와 기여">
        <p>품질 비율은 상품 산술 가정입니다. 품질·SLO 충족이나 검증을 확정하지 않습니다.</p>
        {result.status === 'unknown' ? (
          <p>미산정 · {reason(result.reasonCode)}</p>
        ) : (
          <DataTable
            caption="고정 상품 가정 결과"
            headings={['지표', '값']}
            rows={[
              ['제공 단위', formatScreenAmount(result.deliveredUnits)],
              ['유효 완료', formatScreenAmount(result.effectiveCompletionUnits)],
              [
                '단위 원가',
                !fields.cost.supportIncluded && fields.supportCost === null
                  ? `미산정 · ${reason('SUPPORT_COST_UNKNOWN')}`
                  : result.unitCost === null
                    ? '미산정 · 제공량 0'
                    : money(result.unitCost, fields.currency),
              ],
              [
                '유효 완료당 원가',
                !fields.cost.supportIncluded && fields.supportCost === null
                  ? `미산정 · ${reason('SUPPORT_COST_UNKNOWN')}`
                  : result.costPerEffectiveCompletion === null
                    ? '미산정 · 유효 완료 0'
                    : money(result.costPerEffectiveCompletion, fields.currency),
              ],
              ['가정 매출', money(result.expectedRevenue, fields.currency)],
              [
                '가정 기여',
                'amount' in view.contribution
                  ? money(view.contribution.amount, fields.currency)
                  : `미산정 · ${reason(view.contribution.reasonCode)}`,
              ],
            ]}
          />
        )}
      </ScreenPanel>
      <ScreenPanel title="수요에 따른 예상 기여">
        <p>
          저장한 상품 가격·한도·품질·환불·원가는 유지하고 수요만 변경한 가정입니다. 실제 수요 예측이
          아닙니다.
        </p>
        {graph && (
          <div
            className={styles.tableScroll}
            role="region"
            aria-label="수요 그래프 가로 스크롤"
            tabIndex={0}
          >
            <svg
              role="img"
              aria-label="수요별 가정 기여 그래프"
              viewBox="0 0 560 200"
              width="100%"
              height="200"
              style={{ minWidth: 560, display: 'block' }}
            >
              <g aria-hidden="true" fill="currentColor" fontSize="14">
                <text x="90" y="20" textAnchor="end">
                  기여 ({fields.currency})
                </text>
                <text x="90" y="44" textAnchor="end">
                  {compactNumber(max)}
                </text>
                <text x="90" y="154" textAnchor="end">
                  {compactNumber(min)}
                </text>
                <line x1="100" y1="35" x2="100" y2="150" stroke="currentColor" opacity="0.35" />
                <line x1="100" y1="150" x2="520" y2="150" stroke="currentColor" opacity="0.35" />
                {min < 0 && max > 0 && (
                  <line
                    x1="100"
                    y1={plotY(0)}
                    x2="520"
                    y2={plotY(0)}
                    stroke="currentColor"
                    strokeDasharray="4 4"
                    opacity="0.5"
                  />
                )}
                {view.sensitivity.map((row, index) => (
                  <text key={index} x={100 + index * 105} y="174" textAnchor="middle">
                    {row.demand === null ? '미확인' : compactNumber(row.demand)}
                  </text>
                ))}
                <text x="310" y="195" textAnchor="middle">
                  수요 ({units[fields.unit]})
                </text>
              </g>
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                points={points
                  .map((value, index) => `${100 + index * 105},${plotY(value)}`)
                  .join(' ')}
              />
              {points.map((value, index) => (
                <circle
                  key={index}
                  cx={100 + index * 105}
                  cy={plotY(value)}
                  fill="currentColor"
                  r="4"
                >
                  <title>
                    {view.sensitivity[index]!.demand} ·{' '}
                    {view.sensitivity[index]!.contribution &&
                    'amount' in view.sensitivity[index]!.contribution
                      ? money(
                          (view.sensitivity[index]!.contribution as { amount: string }).amount,
                          fields.currency,
                        )
                      : '미산정'}
                  </title>
                </circle>
              ))}
            </svg>
          </div>
        )}
        <DataTable
          caption="G10 정확한 값 · 원통화 유지"
          headings={['기준 수요 배수', '수요', '가정 매출', '가정 기여']}
          rows={view.sensitivity.map((row) => [
            row.factor,
            row.demand === null ? '미확인' : formatScreenAmount(row.demand),
            row.result.status === 'calculated'
              ? money(row.result.expectedRevenue, fields.currency)
              : `미산정 · ${reason(row.result.reasonCode)}`,
            'amount' in row.contribution
              ? money(row.contribution.amount, fields.currency)
              : `미산정 · ${reason(row.contribution.reasonCode)}`,
          ])}
        />
      </ScreenPanel>
      <ScreenPanel title="거래·할인·환불">
        <p>
          거래 기준 기여{' '}
          {'amount' in view.syntheticRevenueContribution
            ? money(view.syntheticRevenueContribution.amount, fields.currency)
            : `미산정 · ${reason(view.syntheticRevenueContribution.reasonCode)}`}{' '}
          · 실현 성과가 아닙니다.
        </p>
        <p>
          {revenue.status === 'calculated'
            ? `고정 매출 가정 ${money(revenue.revenue, revenue.currency)} · ${view.recognitionPolicy === 'service_period' ? '서비스 기간 기준' : '현금 수취 기준'} · 가정 자료`
            : `매출 미산정 · ${reason(revenue.reasonCode)}`}
        </p>
        <p>
          가정 매출과 거래 자료의 합계는 서로 다른 기준입니다. 거래 가정을 실매출로 확정하지
          않습니다.
        </p>
        {view.feed.choices.map((choice) => (
          <ScreenAction
            key={choice.key}
            unavailable={busy || !view.feed.allowed || !onRefresh}
            unavailableReason={
              busy
                ? '거래 자료를 조회하고 있습니다.'
                : !view.feed.allowed
                  ? '현재 자료 범위에서 거래 feed를 사용할 수 없습니다.'
                  : '거래 자료 조회 기능이 연결되지 않았습니다.'
            }
            onClick={() => onRefresh?.(choice.key)}
          >
            {choice.key === 'standard' ? '기본 거래' : '환불 반영 거래'}{' '}
            {view.revenue ? '갱신·고정' : '선택·고정'}
          </ScreenAction>
        ))}
        {!view.feed.allowed && <p role="status">거래 저장 제한 · {reason(view.feed.reasonCode)}</p>}
        {view.revenue && (
          <>
            <details>
              <summary>거래의 고정 근거</summary>
              <p>매출 개정: {view.revenue.revision.id}</p>
              <p>자료 해시: {view.revenue.revision.payloadHash}</p>
              {view.revenue.revision.records.map((row, index) => (
                <p key={row.transactionKey}>
                  거래 {index + 1}: {row.transactionKey} ·{' '}
                  {date(row.transactionAt, fields.period.timeZone)}
                </p>
              ))}
            </details>
            <DataTable
              caption="거래별 원금액 · 할인·환불은 한 번만 차감"
              headings={['거래', '단위', '수량', '원매출', '할인·credit', '환불', '인식 매출']}
              rows={view.revenue.revision.records.map((row, index) => [
                `거래 ${index + 1}`,
                units[row.unit],
                formatScreenAmount(row.quantity),
                money(row.gross, row.currency),
                money(row.discount, row.currency),
                money(row.refund, row.currency),
                money(row.recognized, row.currency),
              ])}
            />
          </>
        )}
      </ScreenPanel>
    </div>
  )
}
