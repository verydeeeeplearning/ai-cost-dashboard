import type { EnterpriseCostAmountDto, EnterpriseCostValueDto } from './context'
import type { EnterpriseScreenContextDto } from './screen-context'
import type { PortfolioScreenDto } from './portfolio-screen'

export interface OverviewScreenDto {
  readonly context: EnterpriseScreenContextDto
  readonly state: 'ready' | 'loading' | 'empty' | 'error' | 'forbidden'
  readonly selectedId: string | null
  readonly items: readonly {
    readonly id: string
    readonly name: string
    readonly kind: 'portfolio' | 'quality' | 'resource' | 'service' | 'decision'
    readonly status: string
    readonly role: string
    readonly deadline: string | null
    readonly cash: EnterpriseCostAmountDto | null
    readonly humanHours: string | null
    readonly href: string
  }[]
  readonly portfolio: PortfolioScreenDto | null
}
export interface ServiceScreenDto {
  readonly context: EnterpriseScreenContextDto
  readonly id: string
  readonly name: string
  readonly purpose: string
  readonly description?: string | null
  readonly majorContents?: readonly string[]
  readonly deliverables?: readonly string[]
  readonly verificationScope?: string | null
  readonly directSourceLabel?: string
  readonly sharedSourceName?: string | null
  readonly links?: {
    readonly operations?: string
    readonly resource?: string
    readonly contract?: string
  }
  readonly ownerRole: string
  readonly definitionStatus: string
  readonly mappingStatus: string
  readonly observedStatus: string
  readonly directCash: EnterpriseCostAmountDto | null
  readonly humanHours: string | null
  readonly sharedCash: EnterpriseCostAmountDto | null
  readonly sharedHumanHours: string | null
  readonly linkedCases: readonly {
    readonly id: string
    readonly name: string
    readonly state: string
    readonly href: string
    readonly code?: string
    readonly description?: string | null
  }[]
}
export interface CashPlanScreenDto {
  readonly context: EnterpriseScreenContextDto
  readonly directCash: EnterpriseCostAmountDto
  readonly sharedCash: EnterpriseCostAmountDto
  readonly humanHours: string
  readonly totalCost: EnterpriseCostValueDto
  readonly unitCost: EnterpriseCostValueDto
  readonly periodCost: EnterpriseCostValueDto
  readonly lines: readonly {
    readonly name: string
    readonly detail: string
    readonly cash: EnterpriseCostAmountDto
  }[]
  readonly schedule: readonly {
    readonly month: string
    readonly detail: string
    readonly cash: EnterpriseCostAmountDto
    readonly signedCash: EnterpriseCostAmountDto
  }[]
}
export interface ComparisonScreenDto {
  readonly context: EnterpriseScreenContextDto
  readonly baselineCash: EnterpriseCostAmountDto
  readonly pilotCash: EnterpriseCostAmountDto
  readonly pilotHumanHours: string
  readonly directCash: EnterpriseCostAmountDto
  readonly sharedCash: EnterpriseCostAmountDto
}
export interface OperationsScreenDto {
  readonly context: EnterpriseScreenContextDto
  readonly inquiries: string
  readonly retryPercent: string
  readonly acceptancePercent: string
  readonly operationsHours: string
  readonly calls: string
  readonly baselineHours: string
  readonly alternativeHours: string
  readonly netHours: string
  readonly netDirection: 'released' | 'increased' | 'equal'
  readonly adverseHours: string
  readonly acceptedItems: string
  readonly fallbackItems: string
}
export interface ProductScreenDto {
  readonly context: EnterpriseScreenContextDto
  readonly price: string
  readonly quantity: string
  readonly totalCost: EnterpriseCostAmountDto
  readonly unitCost: EnterpriseCostValueDto
  readonly revenue: EnterpriseCostAmountDto
  readonly difference: EnterpriseCostAmountDto
}
