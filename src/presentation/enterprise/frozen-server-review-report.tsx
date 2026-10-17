import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import { supplyChainReviewSummary } from '@/application/enterprise/mappers/supply-chain-review-summary'
import { formatScreenAmount } from './screen-primitives'
import styles from './review-output.module.css'
export function FrozenServerReviewReport({
  report: r,
  receipt,
  humanHoursByRole,
}: {
  readonly report: EnterpriseReviewReport
  readonly receipt: EnterpriseReviewExportReceipt | null
  readonly humanHoursByRole: Readonly<Record<string, string | null>>
}) {
  const doc = r.document
  return (
    <article
      className={styles.report}
      aria-label="고정 서버 보고"
      data-testid="server-review-report"
    >
      <h3>{r.name}</h3>
      <p>
        기간 {r.period.start} ~ {r.period.end} · {r.period.timeZone} · 통화 {r.currency ?? '미확인'}
      </p>
      <details open>
        <summary>보고서 자료 근거</summary>
        <p>
          자료 {r.scope.dataMode} · {r.syntheticDependency ? '예시 입력 포함' : '고정 자료'} · 출력{' '}
          {r.outputPolicy.projection}
        </p>
        {r.syntheticDependency && <p>실제 고객 계약·승인·지급·실현 성과를 뜻하지 않습니다.</p>}
      </details>
      {doc?.format === 'ai-cost-dashboard/portfolio-evaluation' && (
        <dl data-testid="portfolio-report-values">
          <dt>현금</dt>
          <dd>
            {doc.result.costs.cash.status === 'calculated'
              ? `${formatScreenAmount(doc.result.costs.cash.value.amount)} ${doc.result.costs.cash.value.currency}`
              : '미확인'}
          </dd>
          <dt>공수</dt>
          <dd>
            {Object.entries(doc.result.humanMinutesByRole).map(([role, m]) => (
              <span key={role}>
                {role} · {m === null ? '미확인' : `${humanHoursByRole[role]}시간 (${m}분)`}
              </span>
            ))}
          </dd>
          <dt>원가 범위</dt>
          <dd>{doc.result.costScope === 'direct_only' ? '직접비 참고' : doc.result.costScope}</dd>
          <dt>품질·기술</dt>
          <dd>실측 미확인 · 제약 {doc.result.status}</dd>
        </dl>
      )}
      {doc?.format === 'ai-cost-dashboard/token-supply-chain-evaluation' && (
        <dl data-testid="supply-chain-report-values">
          {supplyChainReviewSummary(doc).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p>
        고정 검토와 선택·투자 승인·지급·실행은 각각 별도 기록입니다. 고정 검토만으로 승인을 생성하지
        않습니다.
      </p>
      {!doc && (
        <p data-testid="restricted-report">
          금액·비율·순위·출처 상세는 제한되어 메타정보만 표시합니다.
        </p>
      )}
      <dl>
        <dt>고정 실행</dt>
        <dd>{r.fixed.runId}</dd>
        <dt>고정 fingerprint</dt>
        <dd>{r.fixed.fingerprint}</dd>
        <dt>입력 hash</dt>
        <dd>{r.fixed.inputHash}</dd>
        <dt>결과 hash</dt>
        <dd>{r.fixed.resultHash}</dd>
        <dt>엔진</dt>
        <dd>{r.fixed.engineVersion}</dd>
        <dt>출력 projection hash</dt>
        <dd>{r.projectionHash}</dd>
      </dl>
      {receipt && (
        <dl data-testid="export-receipt">
          <dt>저장 출력 receipt</dt>
          <dd>{receipt.id}</dd>
          <dt>파일</dt>
          <dd>
            {receipt.artifactFormat.toUpperCase()} · {receipt.outputPolicy.projection}
          </dd>
          <dt>원본 SHA-256</dt>
          <dd>{receipt.contentHash}</dd>
          <dt>저장 시각</dt>
          <dd>{receipt.createdAt}</dd>
          <dt>저장 위치 참조</dt>
          <dd>{receipt.storageReference}</dd>
        </dl>
      )}
      <details open>
        <summary>고정 문서·연결 입력·검토 위치</summary>
        <pre>
          {JSON.stringify(
            {
              document: doc,
              engineRefs: r.engineRefs,
              restrictions: r.restrictions,
              returnPosition: r.returnPosition,
            },
            null,
            2,
          )}
        </pre>
      </details>
    </article>
  )
}
