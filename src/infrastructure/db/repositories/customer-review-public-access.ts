import 'server-only'
import { sql } from 'drizzle-orm'
import type { EnterpriseCustomerReviewPublicReferenceAccess } from '@/application/enterprise/ports/customer-review-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import type { PlatformDatabase } from './platform-database'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'

/** 고정 공개 자료의 pointer 링크만 허용한다. unconfirmed 권리를 allowed로 승격하거나 값을 복제하지 않는다. */
export class DrizzleCustomerReviewPublicAccess implements EnterpriseCustomerReviewPublicReferenceAccess {
  constructor(private readonly database: PlatformDatabase) {}
  async requireLinkAccess(
    request: Parameters<EnterpriseCustomerReviewPublicReferenceAccess['requireLinkAccess']>[0],
  ) {
    if (request.purpose !== 'manual_reference_only' || request.scope.dataMode !== 'customer')
      throw new PlatformError('VALIDATION_FAILED')
    const fixed = await new BundledEnterprisePublicEvidenceReader().readFixed(request.reference)
    if (!fixed) throw new PlatformError('NOT_FOUND')
    const registered = await this.database.execute(
      sql`select id from public.enterprise_evidence_source_revisions where scope_key='public' and payload->>'sourceLocation'=${fixed.sourceLocation} and source_kind=${fixed.sourceKind}`,
    )
    const evidence = new DrizzleEnterpriseEvidenceRepository(this.database)
    for (const row of registered.rows) {
      const source = await evidence.getSourceRevision({ scope: 'public' }, String(row.id))
      const control = await evidence.getSourceControl({ scope: 'public' }, String(row.id))
      if (!source || !control || control.state !== 'available' || !control.currentRightsRevisionId)
        throw new PlatformError('NOT_FOUND')
      const rights = await evidence.getRightsRevision(
        { scope: 'public' },
        control.currentRightsRevisionId,
      )
      if (
        !rights ||
        rights.permissions.read === 'denied' ||
        (rights.checkedAt !== null && Date.parse(rights.checkedAt) > request.now.getTime()) ||
        (rights.validFrom !== null && Date.parse(rights.validFrom) > request.now.getTime()) ||
        (rights.validUntil !== null && Date.parse(rights.validUntil) <= request.now.getTime())
      )
        throw new PlatformError('NOT_FOUND')
    }
  }
}
