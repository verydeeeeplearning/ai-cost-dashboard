import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionCostGraphsDto } from '../decision-cost-graphs'
import type { DecisionWorkItemListDto } from './decision-work-items'

export interface DecisionHomeCaseLink {
  readonly contractVersion?: 'token-supply-chain/1'
  readonly name: string
  readonly purpose: string
  readonly caseId: string
  readonly evaluationRunId: string
  readonly period: DecisionCostGraphsDto['result']['afterBasis']['period']
  readonly href: string
}
export interface DecisionHomeDto {
  readonly format: 'ai-cost-dashboard/decision-home'
  readonly context: EnterpriseScope & {
    readonly checkedAt: string
    readonly timeZone: 'Asia/Seoul'
  }
  readonly aggregateScope: 'authorized_work_items'
  readonly workItems: DecisionWorkItemListDto
  readonly caseLinks: Readonly<Record<string, DecisionHomeCaseLink>>
  readonly trend:
    | {
        readonly status: 'available'
        readonly scope: 'linked_work_item'
        readonly workItemId: string
        readonly jobId: string
        readonly link: DecisionHomeCaseLink
        readonly document: DecisionCostGraphsDto
      }
    | { readonly status: 'unavailable'; readonly reason: 'NO_AUTHORIZED_LINKED_GRAPH' }
}
