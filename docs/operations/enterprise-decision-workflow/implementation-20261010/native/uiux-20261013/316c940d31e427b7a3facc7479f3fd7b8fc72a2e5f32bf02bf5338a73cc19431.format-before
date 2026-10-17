'use client'
import type { DecisionCaseListDto } from '@/application/enterprise/dtos/decision-commands'
import type { DecisionEvaluationOption } from '@/application/enterprise/dtos/decision-evaluation-options'
import {
  selectPortfolioEvaluation,
  selectPortfolioAlternative,
  type PortfolioChoiceDraft,
  stableEvaluationReference,
} from './portfolio-choice-draft'
import styles from './screens.module.css'
import css from './portfolio-choice-selector.module.css'

const formatName = (format: DecisionEvaluationOption['format']) =>
  format === 'ai-cost-dashboard/decision-evaluation'
    ? '비용·품질 평가'
    : format === 'ai-cost-dashboard/decision-workflow-evaluation'
      ? '운영 계획 평가'
      : '토큰 공급망 평가'
export function PortfolioChoiceSelector({
  draft,
  index,
  cases,
  evaluations,
  busy,
  onChange,
  onCaseChange,
}: {
  readonly draft: PortfolioChoiceDraft
  readonly index: number
  readonly cases: DecisionCaseListDto['items']
  readonly evaluations: readonly DecisionEvaluationOption[]
  readonly busy: boolean
  readonly onChange: (next: PortfolioChoiceDraft) => void
  readonly onCaseChange: (caseId: string | null) => void
}) {
  const stored = draft.originalAuthorized ? draft.original : null
  const selectedEvaluation = draft.reference?.evaluationRunId ?? stored?.evaluationRunId ?? ''
  const alternatives =
    draft.reference?.alternatives ??
    (stored
      ? [
          {
            alternativeRevisionId: stored.alternativeRevisionId,
            alternativeName: draft.frozenAlternativeName ?? '이전에 저장한 대안',
          },
        ]
      : [])
  return (
    <div className={css.selector}>
      <label className={styles.form}>
        안건 선택 · 후보 {index + 1}
        <select
          aria-label={`안건 선택 · 후보 ${index + 1}`}
          value={draft.caseId ?? ''}
          disabled={busy}
          onChange={(event) => {
            const caseId = event.target.value || null
            onChange({
              ...draft,
              caseId,
              reference: null,
              alternativeRevisionId: null,
              original: null,
              originalAuthorized: false,
              frozenCaseName: undefined,
              frozenAlternativeName: undefined,
              resourcesConfirmed: draft.resourceUsageRevisionIds.length === 0,
            })
            onCaseChange(caseId)
          }}
        >
          <option value="">안건을 선택하세요</option>
          {draft.caseId && !cases.some((item) => item.decisionCase.id === draft.caseId) && (
            <option value={draft.caseId}>
              {draft.frozenCaseName ?? draft.reference?.caseName ?? '현재 선택한 안건'} · 현재 목록
              밖
            </option>
          )}
          {cases.map((item) => (
            <option key={item.decisionCase.id} value={item.decisionCase.id}>
              {item.revision.name} · {item.revision.period.start} ~ {item.revision.period.end}
            </option>
          ))}
        </select>
        {(draft.reference?.caseName || draft.frozenCaseName) && (
          <span>{draft.reference?.caseName ?? draft.frozenCaseName}</span>
        )}
      </label>
      <label className={styles.form}>
        고정 평가 선택 · 후보 {index + 1}
        <select
          aria-label={`고정 평가 선택 · 후보 ${index + 1}`}
          value={selectedEvaluation}
          disabled={busy || !draft.caseId}
          onChange={(event) => {
            const ref = evaluations.find((item) => item.evaluationRunId === event.target.value)
            onChange(
              ref
                ? selectPortfolioEvaluation(draft, ref)
                : {
                    ...draft,
                    reference: null,
                    original: null,
                    originalAuthorized: false,
                    frozenCaseName: undefined,
                    frozenAlternativeName: undefined,
                    alternativeRevisionId: null,
                  },
            )
          }}
        >
          <option value="">고정 평가를 선택하세요</option>
          {selectedEvaluation &&
            !evaluations.some(
              (item) =>
                item.evaluationRunId === selectedEvaluation &&
                item.evaluationFingerprint ===
                  (draft.reference?.evaluationFingerprint ?? stored?.evaluationFingerprint),
            ) && (
              <option value={selectedEvaluation}>
                {draft.reference?.caseName ?? draft.frozenCaseName ?? '이전에 저장한 평가'} · 현재
                목록 밖 ·{' '}
                {stableEvaluationReference(
                  selectedEvaluation,
                  evaluations.map((item) => item.evaluationRunId),
                )}
              </option>
            )}
          {evaluations.map((item) => (
            <option
              key={`${item.evaluationRunId}:${item.evaluationFingerprint}`}
              value={item.evaluationRunId}
            >
              {item.caseName} · {item.period.start} ~ {item.period.end} · {formatName(item.format)}{' '}
              · 저장 {item.createdAt} · 평가{' '}
              {stableEvaluationReference(item.evaluationRunId, [
                ...evaluations.map((row) => row.evaluationRunId),
                selectedEvaluation,
              ])}
            </option>
          ))}
        </select>
        {(draft.reference || stored) && (
          <span>
            {draft.reference
              ? `${draft.reference.caseName} · ${draft.reference.period.start} ~ ${draft.reference.period.end} · ${draft.reference.period.timeZone} · 종료 제외 · 저장 ${draft.reference.createdAt}`
              : `${draft.frozenCaseName} · 이전에 저장한 평가`}
          </span>
        )}
      </label>
      <label className={styles.form}>
        대안 선택 · 후보 {index + 1}
        <select
          aria-label={`대안 선택 · 후보 ${index + 1}`}
          value={draft.alternativeRevisionId ?? ''}
          disabled={busy || !selectedEvaluation}
          onChange={(event) =>
            onChange(
              stored && !draft.reference && event.target.value === stored.alternativeRevisionId
                ? { ...draft, alternativeRevisionId: event.target.value }
                : selectPortfolioAlternative(draft, event.target.value),
            )
          }
        >
          <option value="">이 평가의 대안을 선택하세요</option>
          {alternatives.map((item) => (
            <option key={item.alternativeRevisionId} value={item.alternativeRevisionId}>
              {item.alternativeName}
            </option>
          ))}
        </select>
        {draft.alternativeRevisionId && (
          <span>
            {
              alternatives.find(
                (item) => item.alternativeRevisionId === draft.alternativeRevisionId,
              )?.alternativeName
            }
          </span>
        )}
      </label>
      {!selectedEvaluation && (
        <p>고정 평가를 선택하세요. 최신 평가를 자동으로 선택하지 않습니다.</p>
      )}
      {selectedEvaluation && !draft.alternativeRevisionId && (
        <p>이 평가에 포함된 대안을 선택하세요.</p>
      )}
      {(draft.reference || stored) && (
        <details className={css.references}>
          <summary>연결한 고정 근거</summary>
          <dl>
            <dt>안건 고정 개정</dt>
            <dd>{draft.reference?.caseRevisionId ?? stored?.caseRevisionId}</dd>
            <dt>대안 고정 개정</dt>
            <dd>{draft.alternativeRevisionId ?? '미선택'}</dd>
            <dt>평가 실행</dt>
            <dd>{selectedEvaluation}</dd>
            <dt>평가 지문</dt>
            <dd>{draft.reference?.evaluationFingerprint ?? stored?.evaluationFingerprint}</dd>
            {draft.reference && (
              <>
                <dt>평가 형식·엔진</dt>
                <dd>
                  {draft.reference.format} · {draft.reference.version} ·{' '}
                  {draft.reference.engineVersion}
                </dd>
                <dt>평가 기간</dt>
                <dd>
                  {draft.reference.period.start} ~ {draft.reference.period.end} ·{' '}
                  {draft.reference.period.timeZone} · 종료 제외
                </dd>
              </>
            )}
          </dl>
        </details>
      )}
    </div>
  )
}
