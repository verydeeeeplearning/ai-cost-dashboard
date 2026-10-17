import type {
  PortfolioServerEvaluation,
  PortfolioServerPreview,
} from '@/application/enterprise/dtos/ui-editing'
import { editorMinutesToHours } from '@/application/enterprise/ui-number-input'
import { ScreenTable, formatScreenAmount } from './screen-primitives'
import { formatTcaCost } from './tca-result-detail'
import editor from './enterprise-editor.module.css'
type Document = PortfolioServerEvaluation['document'] | PortfolioServerPreview
const statusLabels = {
  feasible: '조건 충족',
  violated: '조건 위반',
  unknown: '미확인',
} satisfies Record<Document['result']['status'], string>
const scopeLabels = {
  full_tca: '전체원가(TCA) 범위',
  direct_only: '직접비 범위',
  unknown: '비용 범위 미확인',
} satisfies Record<Document['result']['costScope'], string>
const basisLabels = {
  cash: '현금 지출',
  period_cost: '기간 원가',
  commitment: '잔여 의무',
  incremental: '증분 비용',
  avoidable: '회피 가능 비용',
} satisfies Record<keyof Document['result']['costs'], string>
const reasonLabels: Readonly<Record<string, string>> = {
  COST_SCOPE_UNCONFIRMED:
    '이 비용 기준에 필요한 고정 비용 근거가 모두 확인되지 않아 전체 금액을 확정할 수 없습니다.',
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
}
function reasonDescription(reasonCode: string | null) {
  return reasonCode === null
    ? '별도 사유가 제공되지 않았습니다'
    : (knownReasonDescription(reasonCode) ?? '확인할 조건이 남아 있습니다. 원문 근거를 확인하세요.')
}
function knownReasonDescription(reasonCode: string) {
  return Object.hasOwn(reasonLabels, reasonCode) ? reasonLabels[reasonCode] : undefined
}
function costAmount(value: Document['result']['costs'][keyof Document['result']['costs']]) {
  if (value.status === 'calculated') return formatTcaCost(value)
  if (value.status === 'not_applicable') return '해당 없음'
  return `미산정${value.knownPartial ? ` · 확인 부분 ${formatTcaCost({ status: 'calculated', value: value.knownPartial })}` : ''}`
}
export function PortfolioResultDetail({
  document,
  preview = false,
  discloseInputOrigin = true,
}: {
  readonly document: Document
  readonly preview?: boolean
  readonly discloseInputOrigin?: boolean
}) {
  const result = document.result
  return (
    <section
      aria-label={preview ? '저장 전 서버 조합 결과' : '고정 서버 조합 결과'}
      className={editor.stack}
    >
      <p>
        상태 <span>{statusLabels[result.status]}</span> · 비용 범위{' '}
        <span>{scopeLabels[result.costScope]}</span>
      </p>
      <p>비용 범위와 금액 확인 상태는 별도입니다. 선택과 승인·예산은 별도입니다.</p>
      {discloseInputOrigin && (
        <p>
          {result.syntheticDependency
            ? '예시 입력에 의존합니다'
            : '원 평가에 예시 입력 의존 표시가 없습니다'}
        </p>
      )}
      <details>
        <summary>판정 원문</summary>
        <p>
          상태 <code>{result.status}</code> · 비용 범위 <code>{result.costScope}</code>
        </p>
        {discloseInputOrigin && (
          <p>
            예시 입력 의존 <code>{String(result.syntheticDependency)}</code>
          </p>
        )}
        <p>
          지문 <code>{document.fingerprint}</code>
        </p>
      </details>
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
            <th scope="row">{basisLabels[basis as keyof typeof basisLabels]}</th>
            <td>
              <p>{costAmount(value)}</p>
              {value.status !== 'calculated' && (
                <p>
                  {value.status === 'not_applicable'
                    ? (knownReasonDescription(value.reasonCode) ??
                      '해당 없음의 상세 근거는 원문을 확인하세요.')
                    : reasonDescription(value.reasonCode)}
                </p>
              )}
              <details>
                <summary>비용 원문</summary>
                <p>
                  기준 <code>{basis}</code> · 금액 상태 <code>{value.status}</code>
                </p>
                {value.status !== 'calculated' && (
                  <p>
                    사유 <code>{value.reasonCode}</code>
                  </p>
                )}
              </details>
            </td>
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
        {result.constraints.map((constraint, index) => (
          <tr key={`${constraint.id}:${index}`}>
            <th scope="row">고정 제약 {index + 1}</th>
            <td>{statusLabels[constraint.status]}</td>
            <td>
              <p>{reasonDescription(constraint.reasonCode)}</p>
              <details>
                <summary>제약 원문</summary>
                <p>
                  식별자 <code>{constraint.id}</code>
                </p>
                <p>
                  상태 <code>{constraint.status}</code> · 사유{' '}
                  <code>{String(constraint.reasonCode)}</code>
                </p>
              </details>
            </td>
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
