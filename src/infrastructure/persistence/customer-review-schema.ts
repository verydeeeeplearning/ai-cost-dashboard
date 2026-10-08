import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseCustomerReviewCreation } from '@/application/enterprise/ports/customer-review-repository'
import {
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
  enterpriseEvidenceDemoFixture,
} from '@/application/enterprise/evidence-demo-fixtures'
import {
  assertEnterpriseCustomerReview,
  type EnterpriseCustomerReview,
} from '@/domain/enterprise/customer-review'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'

const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
export function parseCustomerReviewCreation(
  value: EnterpriseCustomerReviewCreation,
): EnterpriseCustomerReviewCreation {
  try {
    assertEnterpriseCustomerReview(value.review)
    assertEnterpriseUuid(value.actorUserId)
    assertEnterpriseUuid(value.logicalCommandId)
    if (
      value.dataMode !== 'customer' ||
      value.organizationId !== value.review.organizationId ||
      value.actorUserId !== value.review.createdBy
    )
      throw new Error('scope')
    const { payloadHash, ...unsigned } = value.review
    const fixtureId = ENTERPRISE_EVIDENCE_FIXTURE_IDS.find(
      (id) =>
        enterpriseEvidenceDemoFixture(id).fixtureRevisionId ===
        value.review.derivedFrom.fixtureRevisionId,
    )
    if (
      !fixtureId ||
      hash(unsigned) !== payloadHash ||
      value.requestHash !==
        hash({
          scope: { organizationId: value.organizationId, dataMode: 'customer' },
          fixtureId,
          publicReferences: value.review.publicReferences,
          logicalCommandId: value.logicalCommandId,
        })
    )
      throw new Error('hash')
    const prepared = enterpriseEvidenceDemoFixture(fixtureId).requirements.map((need) => ({
      key: need.key,
      question: need.question,
      ownerRole: need.ownerRole,
      requiredFields: [...need.requiredFields],
      disposition: need.disposition,
      missingReason: '고객 자료는 미입수이며 실제 연결은 보류 중입니다.',
      fixed: null,
      status: 'missing',
    }))
    if (canonicalJson(prepared) !== canonicalJson(value.review.requirements))
      throw new Error('requirements')
    return structuredClone(value)
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
export function customerReviewFromRow(
  row: Record<string, unknown>,
): EnterpriseCustomerReviewCreation {
  const creation = parseCustomerReviewCreation({
    organizationId: String(row.organization_id),
    dataMode: row.data_mode as 'customer',
    actorUserId: String(row.actor_user_id),
    logicalCommandId: String(row.logical_command_id),
    requestHash: String(row.request_hash),
    review: row.payload as EnterpriseCustomerReview,
  })
  if (
    row.id !== creation.review.id ||
    row.revision_id !== creation.review.revisionId ||
    row.payload_hash !== creation.review.payloadHash ||
    new Date(row.created_at as Date | string).toISOString() !== creation.review.createdAt
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return creation
}
