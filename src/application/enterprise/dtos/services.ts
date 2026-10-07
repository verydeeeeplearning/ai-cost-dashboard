import type { BusinessService, BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type { EnterprisePeriod } from '@/domain/enterprise/context'

export interface BusinessServiceFieldsDto {
  readonly name: string
  readonly purpose: string
  readonly ownerRole: string
  readonly consumerScope: string
  readonly organizationalUnitId: string | null
  readonly effectivePeriod: EnterprisePeriod
  readonly lifecycleState?: BusinessServiceRevision['lifecycleState']
  readonly outcomeDefinitionRevisionIds?: readonly string[]
  readonly requirementRevisionId?: string | null
}
export interface BusinessServiceViewDto {
  readonly service: BusinessService
  readonly revision: BusinessServiceRevision
}
export interface BusinessServiceListDto {
  readonly items: readonly BusinessServiceViewDto[]
  readonly nextCursor: string | null
}
