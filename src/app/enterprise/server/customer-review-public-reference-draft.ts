import {
  copyCustomerReviewPublicReferences,
  type CustomerReviewPublicReference,
} from '@/domain/enterprise/customer-review'
import type { CustomerReviewCreateBody } from '@/infrastructure/api-client/enterprise-customer-review-api-client'
import type { EnterpriseEvidenceFixtureId } from '@/application/enterprise/evidence-demo-fixtures'
export function readCustomerReviewPublicDraft(
  text: string,
): readonly CustomerReviewPublicReference[] | null {
  try {
    return copyCustomerReviewPublicReferences(JSON.parse(text))
  } catch {
    return null
  }
}
export function customerReviewCreateBody(
  fixtureId: EnterpriseEvidenceFixtureId,
  text: string,
): CustomerReviewCreateBody {
  const references = readCustomerReviewPublicDraft(text)
  if (!references) throw new Error('공개 자료는 유효한 고정 참조 목록으로 선택해 주세요.')
  return { fixtureId, ...(references.length ? { publicReferences: references } : {}) }
}
