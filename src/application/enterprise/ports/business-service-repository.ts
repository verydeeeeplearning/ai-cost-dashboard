import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { BusinessService, BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type {
  ExistingProjectWorkload,
  ServiceWorkloadBinding,
  ServiceWorkloadBindingRevision,
} from '@/domain/enterprise/service-workload-binding'

export interface BusinessServiceRepository {
  insert(service: BusinessService): Promise<void>
  list(
    scope: EnterpriseScope,
    input: {
      readonly limit: number
      readonly after?: { readonly updatedAt: string; readonly id: string }
    },
  ): Promise<readonly BusinessService[]>
  getById(scope: EnterpriseScope, serviceId: string): Promise<BusinessService | null>
  getRevision(scope: EnterpriseScope, revisionId: string): Promise<BusinessServiceRevision | null>
  listRevisions(
    scope: EnterpriseScope,
    serviceId: string,
    limit: number,
  ): Promise<readonly BusinessServiceRevision[]>
  /** false이면 새 개정도 저장하지 않는다. 이력·head·generation은 같은 transaction에서 저장한다. */
  saveRevision(
    scope: EnterpriseScope,
    input: {
      readonly serviceId: string
      readonly revision: BusinessServiceRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
  /** 기존 scenario JSON을 변경하지 않고 UUID 업무와 고정 개정별 템플릿 대응을 등록한다. */
  registerProjectWorkload(source: ExistingProjectWorkload): Promise<void>
  getProjectWorkload(
    scope: EnterpriseScope,
    projectWorkloadId: string,
    scenarioRevisionId: string,
  ): Promise<ExistingProjectWorkload | null>
  insertWorkloadBinding(binding: ServiceWorkloadBinding): Promise<void>
  /** 동일 binding의 개정·head·generation을 원자 저장하며 CAS 실패 시 아무것도 저장하지 않는다. */
  saveWorkloadBinding(
    scope: EnterpriseScope,
    input: {
      readonly revision: ServiceWorkloadBindingRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
  getWorkloadBindingRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<ServiceWorkloadBindingRevision | null>
  listWorkloadBindingRevisions(
    scope: EnterpriseScope,
    bindingId: string,
    limit: number,
  ): Promise<readonly ServiceWorkloadBindingRevision[]>
  /** 해당 프로젝트 업무·시나리오 개정의 현재 head만 반환한다. 과거 개정은 위 별도 조회를 사용한다. */
  getWorkloadBindings(
    scope: EnterpriseScope,
    projectWorkloadId: string,
    scenarioRevisionId: string,
  ): Promise<readonly ServiceWorkloadBindingRevision[]>
}
