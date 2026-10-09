import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'
import { ScreenPanel, ScreenNotice } from '@/presentation/enterprise/screen-primitives'
import { ServerReviewOutputPanel } from './server-review-output-client'
export function ServerEconomicEvaluationResult({
  revision: r,
  returnPath = '/enterprise/synthetic-server/screens/actuals',
}: {
  readonly revision: EconomicEvaluationRevision
  readonly returnPath?: string
}) {
  const d = r.document
  return (
    <>
      <ScreenPanel title="서버 고정 경제성 결과">
        <ScreenNotice title="고정 입력과 계산 상태">
          자료 모드 {r.dataMode} · 합성 의존 {String(d.syntheticDependency)}. 비용·성과·가치·ROI는
          각각의 서버 상태로 표시합니다. 이 조회는 승인·지급을 실행하지 않습니다.
        </ScreenNotice>
        <div data-testid="server-native-economic">
          <p>
            run {r.id} · 업무 {r.serviceId} · 기간 {d.period.start}~{d.period.end} ·{' '}
            {d.period.timeZone}
          </p>
          <p>
            비용 {d.cost.status} ·{' '}
            {d.cost.amount === null
              ? (d.cost.reasonCode ?? '미산정')
              : `${d.cost.amount} ${d.currency}`}{' '}
            · 알려진 부분{' '}
            {d.cost.knownPartial === null ? '없음' : `${d.cost.knownPartial} ${d.currency}`} ·
            미입수 {d.cost.missingFields.join(' / ') || '없음'}
          </p>
          <p>
            성과 {d.outcome.status} · {d.outcome.value ?? d.outcome.reasonCode ?? '미산정'}
          </p>
          <p>
            가치 {d.value.status} ·{' '}
            {d.value.netBenefit === null
              ? (d.value.reasonCode ?? '미산정')
              : `${d.value.netBenefit} ${d.currency}`}{' '}
            · 근거 {d.value.basis ?? '미확인'}
          </p>
          <p>
            ROI {d.roi.status} · {d.roi.ratio ?? d.roi.reasonCode ?? '미산정'} · 근거{' '}
            {d.roi.basis ?? '미확인'}
          </p>
          <p>
            입력 hash {d.inputHash} · 결과 hash {d.resultHash} · 고정 개정 지문 {r.payloadHash}
          </p>
          <p>
            원장 {d.manifest.costLedgerRevisionId} · {d.manifest.costLedgerHash} · 경계{' '}
            {d.manifest.boundaryRevisionId} · {d.manifest.boundaryHash}
          </p>
          <p>
            성과 자료 {d.manifest.outcomeDatasetRevisionId} · {d.manifest.outcomeDatasetHash} · 정의{' '}
            {d.manifest.definitionRevisionId} · {d.manifest.definitionHash}
          </p>
          <p>
            가치 개정{' '}
            {d.manifest.valueRevisions.map((v) => `${v.id} · ${v.payloadHash}`).join(' / ') ||
              '없음'}{' '}
            · 투자 가정 {d.manifest.investmentAssumption ?? '미입력'} · 제한{' '}
            {d.restrictionCodes.join(' / ') || '없음'}
          </p>
        </div>
      </ScreenPanel>
      <ServerReviewOutputPanel
        key={`economic:${r.dataMode}:${r.id}`}
        target={{
          scope: { organizationId: r.organizationId, dataMode: r.dataMode },
          kind: 'economic',
          runId: r.id,
          expectedFingerprint: r.payloadHash,
          returnPath,
          returnPeriod: d.period,
        }}
      />
    </>
  )
}
