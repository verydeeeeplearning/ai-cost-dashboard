import type { Clock } from '@/application/ports/clock'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { DecisionAnalysisJobs } from './run-decision-analysis-job'

export interface DecisionAnalysisConsumerResult {
  readonly status: 'idle' | 'processed' | 'blocked'
  readonly syntheticDependency: true
  readonly scanned: number
  readonly completed: number
  readonly pending: number
  readonly blocked: number
  readonly conflicts: number
  readonly cursor: string | null
}
/** queue 등록·산식·lease를 복제하지 않고 기존 작업 실행을 직렬 소비합니다. */
export class ConsumeDecisionAnalysisJobs {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly jobs: Pick<DecisionAnalysisJobs, 'run'>
      readonly clock: Clock
      readonly ids: IdGenerator
    },
  ) {}
  async tick(
    context: RequestContext,
    scope: EnterpriseScope,
    limit = 4,
    cursor: string | null = null,
  ): Promise<DecisionAnalysisConsumerResult> {
    assertEnterpriseScope(scope)
    if (cursor !== null) assertEnterpriseUuid(cursor, 'cursor')
    if (scope.dataMode !== 'demo' || !Number.isSafeInteger(limit) || limit < 1 || limit > 20)
      throw new PlatformError('MALFORMED_REQUEST')
    const request = {
      actor: structuredClone(context.actor),
      requestId: context.requestId,
      now: new Date(this.deps.clock.now()),
    }
    const requireActor = async (tx: EnterpriseReadPorts) =>
      tx.currentAccess.requireReadAccess({
        actor: request.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.write',
      })
    const ids = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const actor = await requireActor(tx)
      if (!tx.analysisJobs?.listRunnable) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const selection = {
        requestedBy: actor.userId,
        at: request.now.toISOString(),
        limit,
      }
      const page = await tx.analysisJobs.listRunnable(scope, {
        ...selection,
        ...(cursor === null ? {} : { afterJobId: cursor }),
      })
      return page.length || cursor === null ? page : tx.analysisJobs.listRunnable(scope, selection)
    })
    const result = {
      status: 'idle' as DecisionAnalysisConsumerResult['status'],
      syntheticDependency: true as const,
      scanned: ids.length,
      completed: 0,
      pending: 0,
      blocked: 0,
      conflicts: 0,
      cursor: ids.at(-1) ?? null,
    }
    for (const id of ids) {
      try {
        const job = await this.deps.jobs.run(request, scope, id, this.deps.ids.next())
        if (job.state === 'completed') result.completed++
        else if (job.state === 'queued' || job.state === 'running') result.pending++
        else result.blocked++
      } catch (error) {
        if (!(error instanceof PlatformError)) throw error
        if (
          [
            'FORBIDDEN',
            'EVIDENCE_ACCESS_REVOKED',
            'VALIDATION_BLOCKED',
            'VALIDATION_REQUIRED',
            'ENGINE_VERSION_UNAVAILABLE',
          ].includes(error.code)
        )
          result.blocked++
        else if (['REVISION_CONFLICT', 'NOT_FOUND'].includes(error.code)) result.conflicts++
        else throw error
      }
    }
    await this.deps.unitOfWork.readSnapshot(requireActor)
    result.status =
      result.scanned === 0 ? 'idle' : result.blocked === result.scanned ? 'blocked' : 'processed'
    return result
  }
}
