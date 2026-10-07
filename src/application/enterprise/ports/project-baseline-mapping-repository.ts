import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { BusinessService } from '@/domain/enterprise/business-service'
import type { ProjectBaselineMappingRevision } from '@/domain/enterprise/project-baseline-mapping'

export interface ProjectBaselineMappingRepository {
  insertMapping(
    identity: BusinessService,
    source: { readonly baselineId: string; readonly projectId: string },
  ): Promise<void>
  getMappingRevision(
    scope: EnterpriseScope,
    id: string,
  ): Promise<ProjectBaselineMappingRevision | null>
  saveMappingRevision(
    scope: EnterpriseScope,
    input: {
      readonly revision: ProjectBaselineMappingRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
}
