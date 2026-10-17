import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { PortfolioChoiceDisplay } from '../dtos/portfolio-choice-display'

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const inScope = (a: EnterpriseScope, b: EnterpriseScope) =>
  same(a.organizationId, b.organizationId) && a.dataMode === b.dataMode

/** 호출자는 같은 snapshot에서 모든 평가·대안 의존 자료의 현재 권리를 먼저 검사합니다. */
export async function projectPortfolioChoiceDisplays(
  scope: EnterpriseScope,
  choices: PortfolioRevision['choices'],
  tx: EnterpriseReadPorts,
): Promise<readonly PortfolioChoiceDisplay[]> {
  const result: PortfolioChoiceDisplay[] = []
  for (const choice of choices) {
    const revision = await tx.cases.getRevision(scope, choice.caseRevisionId)
    const alternative = await tx.cases.getAlternativeRevision(scope, choice.alternativeRevisionId)
    if (!revision || !alternative) throw new PlatformError('NOT_FOUND')
    if (
      !inScope(revision, scope) ||
      !inScope(alternative, scope) ||
      !same(revision.id, choice.caseRevisionId) ||
      !same(alternative.id, choice.alternativeRevisionId) ||
      !same(alternative.caseRevisionId, revision.id) ||
      !revision.alternativeRevisionIds.some((id) => same(id, alternative.id))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    result.push({
      choiceId: choice.id,
      caseId: revision.entityId,
      caseRevisionId: choice.caseRevisionId,
      alternativeRevisionId: choice.alternativeRevisionId,
      evaluationRunId: choice.evaluationRunId,
      evaluationFingerprint: choice.evaluationFingerprint,
      frozenCaseName: revision.name,
      frozenAlternativeName: alternative.name,
    })
  }
  return result
}
