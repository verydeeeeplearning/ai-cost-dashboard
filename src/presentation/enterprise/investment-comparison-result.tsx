import type { InvestmentComparison } from '@/application/enterprise/dtos/ui-editing'
import { formatScreenAmount } from './screen-primitives'
const names: Record<string, string> = {
  before: '이전',
  after: '이후',
  delta: '차이',
  baseline: '기준 비용',
  remaining: '유지 비용',
  avoidable: '회피 가능 비용',
  unknown: '미확인',
  costBefore: '이전 조직 비용',
  costAfter: '이후 조직 비용',
  organizationCost: '조직 총비용',
  baselineCost: '기준 총비용',
  afterRemoval: '제거 후 총비용',
  removedDirectCost: '직접 제거 비용',
  sharedCost: '공유 원천 유지 비용',
  allocationImpacts: '배부 변화',
  recipients: '업무별 배부',
  serviceRevisionId: '업무 고정 개정',
  poolRevisionId: '자원 고정 개정',
  sourceCostLineId: '원천 비용 행',
  netSourceChange: '원천 비용 순변화',
  unallocated: '미배분',
  direction: '방향',
  cash: '현금',
  keepCash: '유지 현금',
  keepOutflow: '유지 지급',
  switchCash: '전환 현금',
  switchOutflow: '전환 지급',
  incrementalOutflow: '전환 증분 지급',
  periodCost: '기간 비용',
  keepObligations: '유지 잔여 의무',
  changeObligations: '전환 잔여 의무',
  missingObligations: '누락 잔여 의무',
  unpaid: '미지급',
  hypothetical: '가정 잔여 의무',
  futureHypothetical: '향후 가정 잔여 의무',
  confirmed: '확인 잔여 의무',
  futureConfirmed: '향후 확인 잔여 의무',
  organizationBefore: '이전 조직 총비용',
  organizationAfter: '이후 조직 총비용',
  paid: '기지급',
  currency: '통화',
  amount: '금액',
  reasonCode: '사유',
  knownPartial: '확인 부분',
  status: '상태',
  organizationId: '조직',
  dataMode: '자료 모드',
  syntheticDependency: '예시 입력 의존',
  allocationAmountIsAvoidedCost: '배부액을 회피액으로 사용',
  removalConfidence: '제거 가능성 근거',
  increased: '증가',
  decreased: '감소',
  unchanged: '불변',
}
function Value({ value, depth = 0 }: { readonly value: unknown; readonly depth?: number }) {
  if (value === null) return <span>미확인</span>
  if (typeof value === 'string') return <span>{names[value] ?? value}</span>
  if (typeof value === 'boolean') return <span>{value ? '예' : '아니오'}</span>
  if (typeof value === 'number') return <span>{value}</span>
  if (Array.isArray(value))
    return value.length ? (
      <ol>
        {value.map((row, index) => (
          <li key={index}>
            <Value value={row} depth={depth + 1} />
          </li>
        ))}
      </ol>
    ) : (
      <span>없음</span>
    )
  if (typeof value !== 'object' || depth > 10) return <span>확인 필요</span>
  if (
    'amount' in value &&
    typeof value.amount === 'string' &&
    'currency' in value &&
    typeof value.currency === 'string'
  )
    return (
      <span>
        {formatScreenAmount(value.amount)} {value.currency}
      </span>
    )
  if ('status' in value && value.status === 'calculated' && 'value' in value)
    return <Value value={value.value} depth={depth + 1} />
  return (
    <dl>
      {Object.entries(value).map(([key, item]) => (
        <div key={key}>
          <dt>{names[key] ?? key}</dt>
          <dd>
            <Value value={item} depth={depth + 1} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
export function InvestmentComparisonResult({
  document,
}: {
  readonly document: InvestmentComparison
}) {
  return (
    <section aria-label="고정 입력 투자 비교 결과">
      <p>동일 고정 참조 지문 {document.fingerprint} · 계산 미리보기 · 승인·지급 기록 없음</p>
      <Value value={document.result} />
    </section>
  )
}
