import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFeedSyncRun } from '@/domain/enterprise/decision-feed-sync-run'
import type { RequestContext } from '@/application/platform/request-context'
import type { DecisionFeedStatusView } from '../dtos/decision-feed-status'

export interface DecisionFeedSyncRunReader {
  get(scope: EnterpriseScope, id: string): Promise<DecisionFeedSyncRun | null>
  findCommand(
    scope: EnterpriseScope,
    actorId: string,
    commandId: string,
  ): Promise<DecisionFeedSyncRun | null>
  latest(scope: EnterpriseScope): Promise<DecisionFeedSyncRun | null>
}
export interface DecisionFeedSyncRunRepository extends DecisionFeedSyncRunReader {
  insert(run: DecisionFeedSyncRun): Promise<void>
  claim(
    scope: EnterpriseScope,
    id: string,
    owner: string,
    now: string,
    leaseUntil: string,
  ): Promise<DecisionFeedSyncRun | null>
  finish(
    scope: EnterpriseScope,
    id: string,
    input: {
      readonly owner: string
      readonly leaseGeneration: number
      readonly now: string
      readonly outcome: DecisionFeedSyncRun['outcome']
      readonly receiptIds: readonly string[]
      readonly failed: boolean
    },
  ): Promise<DecisionFeedSyncRun | null>
}
export interface DecisionFeedSyncRunner {
  readonly configuration: {
    readonly generatorVersion: string
    readonly policyVersion: string
    readonly minimumThrough: string
    readonly maximumThrough: string
    readonly intervalMs: number
  }
  run(
    context: RequestContext,
    run: DecisionFeedSyncRun,
  ): Promise<DecisionFeedStatusView & { readonly batchesAttempted: number }>
  read(
    context: RequestContext,
    scope: EnterpriseScope,
    through: string,
  ): Promise<DecisionFeedStatusView>
}
