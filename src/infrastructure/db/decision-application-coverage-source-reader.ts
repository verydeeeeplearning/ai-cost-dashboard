import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ObservationReadPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type {
  DecisionApplicationCoverageSourceReader,
  SyntheticDecisionApplicationCoverageFeed,
} from '@/application/enterprise/ports/decision-application-coverages'
import type { DecisionApplicationCoverageFeedEntry } from '@/application/enterprise/dtos/decision-application-coverage'
const present = <T>(value: T | null | undefined): T => {
  if (value === undefined || value === null) throw new PlatformError('NOT_FOUND')
  return value
}
export class DrizzleDecisionApplicationCoverageSourceReader implements DecisionApplicationCoverageSourceReader {
  constructor(
    private readonly native: ObservationReadPorts,
    private readonly feed?: SyntheticDecisionApplicationCoverageFeed,
  ) {}
  async readFeed(_c: RequestContext, scope: EnterpriseScope, feedId: string) {
    if (!this.feed) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return this.feed.get(scope, feedId)
  }
  async requireCurrentSource(
    c: RequestContext,
    entry: DecisionApplicationCoverageFeedEntry,
    purpose: 'read' | 'process',
  ) {
    const tx = this.native,
      scope = { organizationId: entry.organizationId, dataMode: entry.dataMode }
    const selection = present(await tx.evaluations.getDecisionRecord(scope, entry.decisionRecordId))
    const fixed = present(await tx.cases.getRevision(scope, selection.caseRevisionId))
    const plan = present(await tx.workflow?.getRevision(scope, entry.executionPlanRevisionId))
    const observation = present(
      await tx.observations.getRevision(
        scope,
        'execution_observation',
        entry.executionObservationRevisionId,
      ),
    )
    if (
      selection.selectionType !== 'select' ||
      fixed.entityId !== entry.caseId ||
      !fixed.targets.some(
        (target) => target.type === 'service' && target.serviceId === entry.serviceId,
      ) ||
      plan.kind !== 'execution_plan' ||
      plan.caseRevisionId !== fixed.id ||
      plan.decisionRecordId !== selection.id ||
      !plan.fields.observationRevisionIds.includes(entry.executionObservationRevisionId) ||
      observation.recordKind !== 'execution_observation' ||
      observation.executionPlanId !== plan.entityId ||
      observation.decisionRecordId !== selection.id ||
      observation.serviceId !== entry.serviceId ||
      !['partial', 'applied'].includes(observation.outcome) ||
      Date.parse(entry.actualAppliedAt) > Date.parse(observation.occurredAt)
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const captured = present(await tx.facts?.getFact(scope, entry.sourceId, entry)),
      fact = captured.fact
    if (
      captured.id !== entry.sourceFactRevisionId ||
      fact.payloadHash !== entry.sourceFactPayloadHash ||
      fact.kind !== 'execution' ||
      fact.operation === 'cancel' ||
      fact.data.state !== 'applied' ||
      fact.data.appliedAt !== entry.actualAppliedAt ||
      !entry.syntheticDependency ||
      !fact.syntheticDependency
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const lineage = present(await tx.facts?.readLineage(scope, entry.sourceId, entry))
    if (
      purpose === 'process' &&
      (lineage.state !== 'current' || lineage.current?.payloadHash !== entry.sourceFactPayloadHash)
    )
      throw new PlatformError('STALE_REVISION')
    const context = { scope: 'organization' as const, ...scope }
    await tx.evidence.requireCurrentRights(
      context,
      entry.rightsSourceRevisionId,
      purpose === 'process' ? ['read', 'store', 'process'] : ['read'],
      c.now.toISOString(),
    )
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references: [
        { kind: 'organization', organizationId: scope.organizationId, dataKind: 'project' },
      ],
    })
  }
}
