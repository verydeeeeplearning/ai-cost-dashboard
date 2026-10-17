import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import {
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import {
  assertSameEvidenceContext,
  enterpriseEvidenceScopeKey,
} from '@/domain/enterprise/evidence-source'
import type { EnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import type { PlatformDatabase } from './platform-database'

/** 업무에 적용한 자체 계획 원문입니다. 견적·체결·실측 근거를 대체하지 않습니다. */
export async function readOwnedPlanningEvidence(
  database: PlatformDatabase,
  reader: Pick<EnterpriseEvidenceRepository, 'readFixedEvidenceBinding' | 'requireCurrentRights'>,
  scope: EnterpriseScope,
  refs: readonly EnterpriseEvidenceRef[],
  uses: readonly EnterpriseSourceUse[],
  at: string,
) {
  if (scope.dataMode !== 'demo') throw new PlatformError('VALIDATION_FAILED')
  const context = { scope: 'organization' as const, ...scope }
  const references = []
  const seen = new Set<string>()
  for (const ref of refs) {
    if (ref.scope !== 'organization' || ref.dataType !== 'user_assumption')
      throw new PlatformError('VALIDATION_FAILED')
    assertSameEnterpriseScope(scope, ref)
    const key = `${ref.revisionId}:${ref.applicabilityRevisionId}`
    if (seen.has(key)) continue
    seen.add(key)
    const target = (
      await database.execute(
        sql`select target_revision_id from enterprise_applicability_revisions where id=${ref.applicabilityRevisionId} and scope_key=${enterpriseEvidenceScopeKey(context)}`,
      )
    ).rows[0]
    if (!target) throw new PlatformError('NOT_FOUND')
    const binding = await reader.readFixedEvidenceBinding(
      context,
      ref.revisionId,
      ref.applicabilityRevisionId,
      String(target.target_revision_id),
    )
    if (
      !binding ||
      binding.source.sourceKind !== 'user_assumption' ||
      binding.evidence.provenance.sourceKind !== 'user_assumption' ||
      !binding.evidence.provenance.syntheticDependency ||
      binding.evidence.obtainedBy !== 'estimated' ||
      binding.capture.capture.mode !== 'stored' ||
      binding.capture.storage.kind !== 'native' ||
      binding.applicability.target.type !== 'business_service' ||
      binding.applicability.status !== 'exact' ||
      binding.applicability.reviewedAs !== 'general_reference'
    )
      throw new PlatformError('VALIDATION_FAILED')
    for (const part of [binding.source, binding.evidence, binding.capture, binding.applicability])
      assertSameEvidenceContext(context, part.context)
    if (uses.length) await reader.requireCurrentRights(context, binding.source.id, uses, at)
    references.push({
      scopeKey: enterpriseEvidenceScopeKey(context),
      evidenceRevisionId: ref.revisionId,
      applicabilityId: ref.applicabilityRevisionId,
    })
  }
  return references
}
