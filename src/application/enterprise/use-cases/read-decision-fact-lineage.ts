import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import {
  decisionFactChangeFrom,
  assertDecisionFactIdentity,
  type DecisionFactIdentity,
} from '@/domain/enterprise/decision-fact-lineage'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import { decisionFactDataReferences } from '../decision-fact-access'

export class ReadDecisionFactLineage {
  constructor(private readonly unitOfWork: EnterpriseUnitOfWork) {}
  async execute(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly sourceId: string
      readonly key: DecisionFactIdentity
    },
  ) {
    const fixed = structuredClone(input),
      request = structuredClone(context)
    assertEnterpriseScope(fixed.scope)
    assertDecisionFactIdentity(fixed.key)
    const access = {
      actor: request.actor,
      organizationId: fixed.scope.organizationId,
      action: 'enterprise.read' as const,
    }
    const result = await this.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(access)
      if (!tx.facts) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const captured = await tx.facts.getFact(fixed.scope, fixed.sourceId, fixed.key)
      if (!captured) throw new PlatformError('NOT_FOUND')
      await tx.currentAccess.requireReadAccess({
        ...access,
        references: decisionFactDataReferences(fixed.scope, [captured.fact.kind]),
      })
      const lineage = await tx.facts.readLineage(fixed.scope, fixed.sourceId, fixed.key)
      if (!lineage) throw new PlatformError('NOT_FOUND')
      const references = decisionFactDataReferences(
        fixed.scope,
        lineage.revisions.map((v) => v.kind),
      )
      await tx.currentAccess.requireReadAccess({ ...access, references })
      const anchor = lineage.revisions.find(
        (v) =>
          v.sourceRecordKey === fixed.key.sourceRecordKey &&
          v.sourceRevision === fixed.key.sourceRevision,
      )!
      return { lineage, changeFromAnchor: decisionFactChangeFrom(anchor, lineage), references }
    })
    await this.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({ ...access, references: result.references }),
    )
    return { lineage: result.lineage, changeFromAnchor: result.changeFromAnchor }
  }
}
