import type {
  PortfolioServerEvaluation,
  PortfolioServerPreview,
} from '@/application/enterprise/dtos/ui-editing'
import { editorMinutesToHours } from '@/application/enterprise/ui-number-input'
import { ScreenTable, formatScreenAmount } from './screen-primitives'
import { formatTcaCost } from './tca-result-detail'
import editor from './enterprise-editor.module.css'
type Document = PortfolioServerEvaluation['document'] | PortfolioServerPreview
export function PortfolioResultDetail({
  document,
  preview = false,
}: {
  readonly document: Document
  readonly preview?: boolean
}) {
  const result = document.result
  return (
    <section
      aria-label={preview ? '저장 전 서버 조합 결과' : '고정 서버 조합 결과'}
      className={editor.stack}
    >
      <p>
        상태 {result.status} · 비용 범위 {result.costScope} · 합성 의존{' '}
        {String(result.syntheticDependency)} · 지문 {document.fingerprint}
      </p>
      <p>
        기간 {result.inputManifest.period.start} ~ {result.inputManifest.period.end} ·{' '}
        {result.inputManifest.currency}
      </p>
      <ScreenTable
        label={preview ? '조합 미리보기 비용' : '고정 조합 비용'}
        headings={['비용 기준', '같은 고정 입력의 비용']}
      >
        {Object.entries(result.costs).map(([basis, value]) => (
          <tr key={basis}>
            <th scope="row">{basis}</th>
            <td>{formatTcaCost(value)}</td>
          </tr>
        ))}
      </ScreenTable>
      {Object.entries(result.humanMinutesByRole).map(([role, minutes]) => (
        <p key={role}>
          {role} 공수{' '}
          {minutes === null
            ? '미확인'
            : `${formatScreenAmount(minutes)}분 · ${formatScreenAmount(editorMinutesToHours(minutes))}시간`}
        </p>
      ))}
      <ScreenTable
        label={preview ? '조합 미리보기 제약' : '고정 조합 제약'}
        headings={['고정 제약', '판정', '사유']}
      >
        {result.constraints.map((constraint) => (
          <tr key={constraint.id}>
            <th scope="row">{constraint.id}</th>
            <td>{constraint.status}</td>
            <td>{constraint.reasonCode ?? '같은 기준 확인'}</td>
          </tr>
        ))}
      </ScreenTable>
      <p>
        누락 선행 {result.missingDependencyChoiceIds.join(', ') || '없음'} · 자동 승인·구매 없음
      </p>
      <details>
        <summary>고정 후보·중복 제거 원천 확인</summary>
        <p>경제 사건 {result.sourceEconomicEventIds.join(', ') || '없음'}</p>
        {result.inputManifest.choices.map((choice) => (
          <p key={choice.id}>
            후보 {choice.id} · 고정 대안 {choice.alternativeRevisionId} · 평가{' '}
            {choice.evaluationRunId} · 지문 {choice.evaluationFingerprint}
          </p>
        ))}
      </details>
      <p>
        최적 조합·실현 ROI·실측 기술 SLO로 해석하지 않습니다. 품질 미확인은 승인 보류 조건입니다.
      </p>
    </section>
  )
}
