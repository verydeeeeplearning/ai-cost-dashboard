import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  BillingDemoAdmission,
  BillingMappingRevision,
  BillingMappingHead,
} from '@/domain/enterprise/billing-scope-mapping'
export interface BillingScopeMappingRepository {
  admission(scope: EnterpriseScope, id: string): Promise<BillingDemoAdmission | null>
  admissionForImport(scope: EnterpriseScope, importId: string): Promise<BillingDemoAdmission | null>
  insertAdmission(revision: BillingDemoAdmission): Promise<void>
  current(scope: EnterpriseScope, mappingId: string): Promise<BillingMappingHead | null>
  revision(scope: EnterpriseScope, revisionId: string): Promise<BillingMappingRevision | null>
  save(
    revision: BillingMappingRevision,
    expected: { revisionId: string | null; generation: number },
  ): Promise<boolean>
  affected(
    organizationId: string,
    provider: string,
    account: string,
    importIds: readonly string[],
  ): Promise<readonly BillingMappingRevision[]>
  validateCurrentSources(
    revision: BillingMappingRevision,
    purpose: 'read' | 'process',
    context?: RequestContext,
  ): Promise<void>
}
