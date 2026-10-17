import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { ReviseEnterpriseEvidenceInput } from './revise-evidence'
import { ReviseEnterpriseEvidence } from './revise-evidence'
import type { EvidenceRightsReviewInput } from './review-source-rights'
import { ReviewEnterpriseSourceRights } from './review-source-rights'
import { ChangeEnterpriseEvidenceState } from './change-evidence-state'

export interface PublicEconomicSourcePlan {
  readonly revisionId: string
  readonly normalizedHash: string
  readonly source: ReviseEnterpriseEvidenceInput
  readonly rights: EvidenceRightsReviewInput
}
/** 공개 snapshot의 정상 최초 등록만 담당합니다. 기존 권리·상태·출처 revision을 바꾸지 않습니다. */
export class PreparePublicEconomicSources {
  constructor(
    private readonly deps: {
      evidence: EnterpriseEvidenceCommandDependencies
      plans: readonly PublicEconomicSourcePlan[]
    },
  ) {}
  async execute(c: RequestContext, _scope: EnterpriseScope, tx: ObservationTransactionalPorts) {
    const actor = await tx.evidenceAccess.requireEvidenceWrite(c.actor, { scope: 'public' })
    if (!tx.publicEconomicInputs) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const inventory = await tx.publicEconomicInputs.list()
    const result: { revisionId: string; sourceRevisionId: string; created: boolean }[] = []
    for (const plan of this.deps.plans) {
      const documents = inventory.filter((row) =>
        row.revisions.some(
          (revision) =>
            revision.revisionId === plan.revisionId &&
            revision.normalizedHash === plan.normalizedHash,
        ),
      )
      if (documents.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
      const kind = documents[0]!.kind
      const items = await tx.publicEconomicInputs.listFixedItems({
        kind,
        revisionId: plan.revisionId,
        conditions: {},
        limit: 1,
      })
      if (items.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
      const metadata = await tx.publicEconomicInputs.readFixed({
        ...items[0]!,
        expectedNormalizedHash: plan.normalizedHash,
      })
      if (!metadata) throw new PlatformError('INTEGRITY_VIOLATION')
      if (metadata.sourceRevisionId) {
        const fixed = await tx.evidence.getSourceRevision(
          { scope: 'public' },
          metadata.sourceRevisionId,
        )
        if (
          !fixed ||
          canonicalJson(plan.source.fields) !==
            canonicalJson({
              sourceKind: fixed.sourceKind,
              publisher: fixed.publisher,
              sourceLocation: fixed.sourceLocation,
              accessMethod: fixed.accessMethod,
              sourceUnit: fixed.sourceUnit,
              sourceSchemaVersion: fixed.sourceSchemaVersion,
              catalogSourceId: fixed.catalogSourceId,
            })
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        result.push({ revisionId: plan.revisionId, sourceRevisionId: fixed.id, created: false })
        continue
      }
      const audit = async (
        action:
          | 'enterprise.evidence.source_created'
          | 'enterprise.evidence.rights_reviewed'
          | 'enterprise.evidence.state_changed',
        revision: EnterpriseRevision,
        targetId: string,
      ) =>
        recordAuditEvent(
          { ...c, actor },
          {
            organizationId: null,
            action,
            targetId,
            beforeRevisionId: null,
            afterRevisionId: revision.id,
            details: {
              revisionId: revision.id,
              generation: revision.revisionNo,
              dataMode: 'public',
              reasonCode: 'FIXED_PUBLIC_SOURCE_REGISTERED',
            },
          },
          tx.audit,
        )
      const ids: string[] = []
      for (const key of ['source', 'source-revision']) {
        const h = await this.deps.evidence.hasher.sha256Hex(
          `${plan.source.fields.sourceSchemaVersion}:${key}`,
        )
        ids.push(
          `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`,
        )
      }
      let next = 0
      const deps = { ...this.deps.evidence, clock: { now: () => c.now.toISOString() } }
      const source = (
        await new ReviseEnterpriseEvidence({
          ...deps,
          ids: { next: () => ids[next++] ?? deps.ids.next() },
        }).execute(actor, { scope: 'public' }, plan.source, tx)
      ).source
      await audit('enterprise.evidence.source_created', source, source.entityId)
      const rights = await new ReviewEnterpriseSourceRights(deps).execute(
        actor,
        { scope: 'public' },
        source.id,
        plan.rights,
        { revisionId: null, generation: 0 },
        tx,
      )
      await audit('enterprise.evidence.rights_reviewed', rights, source.entityId)
      const state = await new ChangeEnterpriseEvidenceState(deps).execute(
        actor,
        { scope: 'public' },
        source.id,
        { state: 'available', reasonCode: 'FIXED_PUBLIC_SOURCE_REGISTERED' },
        { revisionId: null, generation: 0 },
        tx,
      )
      await audit('enterprise.evidence.state_changed', state, source.entityId)
      result.push({ revisionId: plan.revisionId, sourceRevisionId: source.id, created: true })
    }
    return { sources: result, rightsAndStateOverwritten: false as const }
  }
}
