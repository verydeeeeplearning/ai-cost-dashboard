import { PlatformError } from '@/application/platform/platform-errors'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { EnterprisePublicReferenceRequest } from '../ports/public-evidence-reader'
import {
  enterpriseEvidenceDemoFixture,
  type EnterpriseEvidenceFixtureId,
} from '../evidence-demo-fixtures'
/** 고객 전환 입력서만 준비합니다. CUSTOMER-01~03 재개 전 운영 생성은 활성화하지 않습니다. */
export class CreateEnterpriseCustomerReview {
  constructor(private readonly ids: IdGenerator) {}
  prepare(
    fixtureId: EnterpriseEvidenceFixtureId,
    publicReferences: readonly EnterprisePublicReferenceRequest[] = [],
  ) {
    const fixture = enterpriseEvidenceDemoFixture(fixtureId)
    for (const reference of publicReferences)
      if (/^(latest|current|head)$/i.test(reference.revisionId))
        throw new PlatformError('VALIDATION_FAILED')
    return {
      id: this.ids.next(),
      revisionId: this.ids.next(),
      dataMode: 'customer' as const,
      status: 'connection_deferred' as const,
      customerConnection: 'CUSTOMER-01~03' as const,
      derivedFrom: {
        fixtureRevisionId: fixture.fixtureRevisionId,
        relationship: 'audit_only' as const,
      },
      internalValues: {},
      observations: [],
      publicReferences: publicReferences.map((ref) => ({ ...ref })),
      requirements: fixture.requirements.map((need) => ({
        ...need,
        fixed: null,
        status: 'missing' as const,
      })),
      syntheticDependency: false,
    }
  }
  execute(): never {
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
}
