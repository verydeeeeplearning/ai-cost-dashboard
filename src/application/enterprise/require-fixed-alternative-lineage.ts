import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { alternativeToDto } from './mappers/alternative'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'

function semantic(value: AlternativeRevision) {
  const dto = alternativeToDto(value)
  const eventKeys = new Map<string, number>()
  for (const component of dto.components) {
    for (const line of component.costLines) {
      if (!eventKeys.has(line.economicEventId)) eventKeys.set(line.economicEventId, eventKeys.size)
    }
  }
  return {
    name: dto.name,
    changeType: dto.changeType,
    currency: dto.currency,
    requirementRevisionId: dto.requirementRevisionId,
    outcomeDefinitionRevisionId: dto.outcomeDefinitionRevisionId,
    syntheticDependency: dto.syntheticDependency,
    period: dto.period,
    costCoverage: dto.costCoverage,
    missingCostFields: dto.missingCostFields,
    qualityRatio: dto.qualityRatio,
    ...(dto.responseTime === undefined ? {} : { responseTime: dto.responseTime }),
    outcome: dto.outcome,
    evidence: dto.evidence,
    ...(dto.workloadResultBindings !== undefined
      ? { workloadResultBindings: dto.workloadResultBindings }
      : {}),
    assumptions: dto.assumptions,
    components: dto.components.map(({ id, ...component }) => {
      void id
      return {
        ...component,
        costLines: component.costLines.map(({ id, ...line }) => {
          void id
          return {
            ...line,
            economicEventId: eventKeys.get(line.economicEventId),
            includedInEconomicEventId:
              line.includedInEconomicEventId === null
                ? null
                : (eventKeys.get(line.includedInEconomicEventId) ?? line.includedInEconomicEventId),
          }
        }),
      }
    }),
  }
}
/** 정확한 원래 TCA를 재사용한 개정의 같은 대안만 연결합니다. 값이나 원래 source context는 바꾸지 않습니다. */
export async function requireFixedAlternativeLineage(
  tx: EnterpriseReadPorts,
  scope: EnterpriseScope,
  input: {
    caseId: string
    currentCaseRevisionId: string
    currentAlternativeRevisionId: string
    originalCaseRevisionId: string
    originalAlternativeRevisionId: string
  },
) {
  const currentCase = await tx.cases.getRevision(scope, input.currentCaseRevisionId),
    oldCase = await tx.cases.getRevision(scope, input.originalCaseRevisionId),
    current = await tx.cases.getAlternativeRevision(scope, input.currentAlternativeRevisionId),
    original = await tx.cases.getAlternativeRevision(scope, input.originalAlternativeRevisionId)
  if (
    !currentCase ||
    !oldCase ||
    !current ||
    !original ||
    currentCase.entityId !== input.caseId ||
    oldCase.entityId !== input.caseId ||
    current.caseRevisionId !== currentCase.id ||
    original.caseRevisionId !== oldCase.id ||
    current.entityId !== original.entityId ||
    currentCase.currency !== oldCase.currency ||
    currentCase.costBasis !== oldCase.costBasis ||
    canonicalJson(currentCase.period) !== canonicalJson(oldCase.period) ||
    canonicalJson(currentCase.targets) !== canonicalJson(oldCase.targets) ||
    canonicalJson(semantic(current)) !== canonicalJson(semantic(original))
  )
    throw new PlatformError('INTEGRITY_VIOLATION', 'FIXED_ALTERNATIVE_SEMANTIC_MISMATCH')
  let cursor = currentCase
  for (let count = 0; count < 100; count++) {
    if (cursor.id === oldCase.id) return
    if (!cursor.parentRevisionId) break
    const parent = await tx.cases.getRevision(scope, cursor.parentRevisionId)
    if (!parent || parent.entityId !== input.caseId) break
    cursor = parent
  }
  throw new PlatformError('INTEGRITY_VIOLATION', 'FIXED_ALTERNATIVE_ANCESTOR_MISMATCH')
}
