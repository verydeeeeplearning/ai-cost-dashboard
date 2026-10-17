import type {
  DecisionCaseViewDto,
  DecisionPreviewDto,
} from '@/application/enterprise/dtos/decisions'
import type { DecisionEvaluationViewDto } from '@/application/enterprise/dtos/decision-commands'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import { decisionQualityChartPoint } from '@/application/enterprise/mappers/decision-comparison-graphs'
import { ScreenTable, formatScreenAmount } from './screen-primitives'

const states = { satisfied: '충족', violated: '미충족', undetermined: '미확인' } as const
const names = {
  quality: '품질',
  budget: '예산',
  human_minutes: '공수',
  response_time_ms: '응답시간',
} as const
const scopes = {
  full_tca: '전체 비용 검토',
  direct_only: '직접비',
  unknown: '비용 범위 미확인',
} as const
/** 미리보기의 실제 결과와 그때 읽은 안건 이름·조건만 보여줍니다. */
export function DecisionPreviewSummary({
  view,
  preview,
  evaluation,
}: {
  readonly view: DecisionCaseViewDto
  readonly preview: DecisionPreviewDto
  readonly evaluation?: DecisionEvaluationViewDto | null
}) {
  const document = evaluation?.document ?? preview.document
  return (
    <section aria-label={evaluation ? '고정 평가 확인' : '미리보기 평가 확인'}>
      <ScreenTable
        label={evaluation ? '고정 평가 금액과 제약' : '미리보기 평가 금액과 제약'}
        headings={['대안', '비용 범위', '평가 금액', '제약 판정']}
      >
        {document.result.alternativeResults.map((row) => (
          <tr key={row.alternativeRevisionId}>
            <th scope="row">
              {view.alternatives.find((value) => value.id === row.alternativeRevisionId)?.name ??
                '대안'}
            </th>
            <td>{scopes[row.totalCostScope]}</td>
            <td>
              <CostValueCell cost={row.totalCost} />
            </td>
            <td>
              {row.constraintResults.length
                ? row.constraintResults.map((result) => {
                    const condition = view.revision.constraints.find(
                      (value) => value.id === result.constraintId,
                    )
                    const threshold = condition
                      ? condition.kind === 'quality'
                        ? `${decisionQualityChartPoint(condition.threshold)?.percentage}%`
                        : `${formatScreenAmount(condition.threshold)} ${condition.kind === 'budget' ? view.revision.currency : '분'}`
                      : null
                    return (
                      <div key={result.constraintId}>
                        {condition ? names[condition.kind] : '조건'}
                        {threshold
                          ? ` · ${threshold} ${condition?.operator === 'lte' ? '이하' : '이상'}`
                          : ''}{' '}
                        · {states[result.status]}
                        {result.required ? ' · 필수' : ''}
                      </div>
                    )
                  })
                : '제약 조건 없음'}
            </td>
          </tr>
        ))}
      </ScreenTable>
      <p>
        제약 판정은 이 평가의 고정 입력에 대한 결과입니다. 실제 성과나 승인으로 해석하지 않습니다.
      </p>
      <details>
        <summary>{evaluation ? '고정 평가 식별 근거' : '미리보기 식별 근거'}</summary>
        <dl>
          <dt>안건 개정</dt>
          <dd>
            <code>{preview.caseRevisionId}</code>
          </dd>
          <dt>평가 지문</dt>
          <dd>
            <code>{document.fingerprint}</code>
          </dd>
          <dt>입력 지문</dt>
          <dd>
            <code>{document.inputManifestHash}</code>
          </dd>
          <dt>결과 지문</dt>
          <dd>
            <code>{document.resultHash}</code>
          </dd>
        </dl>
      </details>
    </section>
  )
}
