import type { PortfolioChoiceInput as PortfolioChoice } from '@/application/enterprise/dtos/portfolio-choice-display'
import type { DecisionEvaluationOption } from '@/application/enterprise/dtos/decision-evaluation-options'
import type { PortfolioChoiceDisplay } from '@/application/enterprise/dtos/portfolio-choice-display'
export type { PortfolioChoiceDisplay } from '@/application/enterprise/dtos/portfolio-choice-display'
export function stableEvaluationReference(id: string, ids: readonly string[]): string {
  for (let length = 8; length < id.length; length += 4) {
    const prefix = id.slice(0, length)
    if (!ids.some((other) => other !== id && other.startsWith(prefix))) return prefix
  }
  return id
}

export interface PortfolioChoiceDraft extends Omit<
  PortfolioChoice,
  'id' | 'caseRevisionId' | 'alternativeRevisionId' | 'evaluationRunId' | 'evaluationFingerprint'
> {
  readonly id: string
  readonly persistedId: string | null
  readonly caseId: string | null
  readonly reference: DecisionEvaluationOption | null
  readonly alternativeRevisionId: string | null
  readonly original: PortfolioChoice | null
  readonly resourcesConfirmed: boolean
  readonly selected: boolean
  readonly originalAuthorized?: boolean
  readonly frozenCaseName?: string
  readonly frozenAlternativeName?: string
}
export function emptyPortfolioChoiceDraft(id: string, startsAt: string): PortfolioChoiceDraft {
  return {
    id,
    persistedId: null,
    caseId: null,
    reference: null,
    alternativeRevisionId: null,
    original: null,
    startsAt,
    readyAt: null,
    scale: '1',
    laborRoleId: '담당자',
    required: false,
    dependsOnChoiceIds: [],
    exclusiveGroupId: null,
    resourceUsageRevisionIds: [],
    resourcesConfirmed: true,
    selected: false,
  }
}
export function portfolioChoiceDraft(
  choice: PortfolioChoice,
  selected: boolean,
  display?: PortfolioChoiceDisplay,
): PortfolioChoiceDraft {
  const authorized =
    display?.choiceId === choice.id &&
    display.caseRevisionId === choice.caseRevisionId &&
    display.alternativeRevisionId === choice.alternativeRevisionId &&
    display.evaluationRunId === choice.evaluationRunId &&
    display.evaluationFingerprint === choice.evaluationFingerprint &&
    typeof display.caseId === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(display.caseId) &&
    typeof display.frozenCaseName === 'string' &&
    display.frozenCaseName.trim().length > 0 &&
    typeof display.frozenAlternativeName === 'string' &&
    display.frozenAlternativeName.trim().length > 0
  return {
    ...choice,
    persistedId: choice.id,
    caseId: authorized ? display.caseId : null,
    reference: null,
    original: choice,
    resourcesConfirmed: true,
    selected,
    originalAuthorized: authorized,
    ...(authorized
      ? {
          frozenCaseName: display.frozenCaseName,
          frozenAlternativeName: display.frozenAlternativeName,
        }
      : {}),
  }
}
export function selectPortfolioEvaluation(
  draft: PortfolioChoiceDraft,
  reference: DecisionEvaluationOption,
): PortfolioChoiceDraft {
  return {
    ...draft,
    reference,
    alternativeRevisionId: null,
    original: null,
    originalAuthorized: false,
    frozenCaseName: undefined,
    frozenAlternativeName: undefined,
    resourcesConfirmed: draft.resourceUsageRevisionIds.length === 0,
  }
}
export function selectPortfolioAlternative(
  draft: PortfolioChoiceDraft,
  alternativeRevisionId: string,
): PortfolioChoiceDraft {
  return {
    ...draft,
    alternativeRevisionId: draft.reference?.alternatives.some(
      (row) => row.alternativeRevisionId === alternativeRevisionId,
    )
      ? alternativeRevisionId
      : null,
  }
}
export function portfolioChoiceFromDraft(
  draft: PortfolioChoiceDraft,
  id = draft.persistedId,
): PortfolioChoice | null {
  if (!id || !draft.resourcesConfirmed) return null
  if (
    !draft.laborRoleId.trim() ||
    !/^\d+(\.\d+)?$/.test(draft.scale) ||
    !/[1-9]/.test(draft.scale) ||
    !Number.isFinite(Date.parse(draft.startsAt)) ||
    (draft.readyAt !== null &&
      (!Number.isFinite(Date.parse(draft.readyAt)) ||
        Date.parse(draft.readyAt) < Date.parse(draft.startsAt)))
  )
    return null
  const ref = draft.reference
  const original = draft.originalAuthorized ? draft.original : null
  const uuid = (value: string | null | undefined) =>
    typeof value === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
  if (
    !uuid(id) ||
    !uuid(ref?.caseRevisionId ?? original?.caseRevisionId) ||
    !uuid(ref?.evaluationRunId ?? original?.evaluationRunId) ||
    !uuid(draft.alternativeRevisionId) ||
    !/^[a-f0-9]{64}$/.test(ref?.evaluationFingerprint ?? original?.evaluationFingerprint ?? '') ||
    draft.dependsOnChoiceIds.some((value) => !uuid(value)) ||
    draft.resourceUsageRevisionIds.some((value) => !uuid(value))
  )
    return null
  if (
    !draft.alternativeRevisionId ||
    (!ref && !original) ||
    (ref &&
      !ref.alternatives.some((row) => row.alternativeRevisionId === draft.alternativeRevisionId))
  )
    return null
  return {
    id,
    caseRevisionId: ref?.caseRevisionId ?? original!.caseRevisionId,
    alternativeRevisionId: draft.alternativeRevisionId,
    evaluationRunId: ref?.evaluationRunId ?? original!.evaluationRunId,
    evaluationFingerprint: ref?.evaluationFingerprint ?? original!.evaluationFingerprint,
    startsAt: draft.startsAt,
    readyAt: draft.readyAt,
    scale: draft.scale,
    laborRoleId: draft.laborRoleId,
    required: draft.required,
    dependsOnChoiceIds: draft.dependsOnChoiceIds,
    exclusiveGroupId: draft.exclusiveGroupId,
    resourceUsageRevisionIds: draft.resourceUsageRevisionIds,
  }
}
export function portfolioChoiceRemovalReason(
  choices: readonly PortfolioChoiceDraft[],
  id: string,
  constraints: readonly { readonly kind: string; readonly choiceId?: string }[] = [],
): string | null {
  if (constraints.some((row) => row.kind === 'quality' && row.choiceId === id))
    return '품질 제약이 이 후보를 참조합니다. 품질 제약을 먼저 수정하세요.'
  return choices.some((row) => row.dependsOnChoiceIds.includes(id))
    ? '다른 후보가 이 후보를 선행 후보로 참조합니다. 선행 관계를 먼저 해제하세요.'
    : null
}
