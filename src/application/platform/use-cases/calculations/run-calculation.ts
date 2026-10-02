import {
  resolveCalculationReferences,
  scopedReferenceData,
} from '@/application/platform/calculation/resolve-calculation-references'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { engineVersionOf } from '@/application/engine-version'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import {
  CalculateRevision,
  type CalculateRevisionDependencies,
} from '@/application/platform/calculation/calculate-revision'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertQuota } from '@/application/platform/revision-writer'
import { hardwareSourcesOf, type HardwareSources } from '@/application/scenario/hardware-references'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { withProjectTransaction } from '../projects/project-context'
import { calculationRunDto, requireRevision } from './calculation-context'

export interface RunCalculationRequest {
  readonly scenarioRevisionId: string
  readonly releaseId?: string
  readonly engineVersion?: string
}
export interface RunCalculationDependencies extends HardwareSources {
  readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
  readonly ids: IdGenerator
  readonly hasher: Hasher
  readonly timer: CalculateRevisionDependencies['timer']
  readonly commitSha?: string | null
  readonly reportBuilder?: CalculateRevisionDependencies['reportBuilder']
}

/** U38: 완료 실행을 재사용하며, 실패 실행의 재시도는 새 이력으로 기록한다. */
export class RunCalculation {
  constructor(private readonly dependencies: RunCalculationDependencies) {}
  execute(
    context: RequestContext,
    request: RunCalculationRequest,
    transaction?: ProjectTransactionalPorts,
  ) {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        const { revision } = await requireRevision(
          tx,
          context,
          request.scenarioRevisionId,
          'calculation.run',
          true,
        )
        const input = revision.input as ScenarioInput
        if (request.engineVersion !== undefined && request.engineVersion !== engineVersionOf(input))
          throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
        if (request.releaseId !== undefined && request.releaseId !== revision.referenceReleaseId)
          throw new PlatformError(
            'VALIDATION_FAILED',
            '기준정보를 변경하려면, 가격 갱신 목적으로 시나리오를 복제한다.',
            { details: { purpose: 'price_refresh' } },
          )
        const usage = await tx.usage.lockForUpdate(revision.organizationId)
        if (usage === null) throw new PlatformError('INTEGRITY_VIOLATION')
        // 저장한 개정본의 참조를 같은 ID로 다시 해석한다. 철회한 버전도 과거 입력의 재계산에는 사용할 수 있다.
        const references =
          tx.releaseReferences === undefined
            ? null
            : await resolveCalculationReferences(
                {
                  input,
                  organizationId: revision.organizationId,
                  actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
                  keptReleaseId: revision.referenceReleaseId,
                },
                tx.releaseReferences,
              )
        const scoped = scopedReferenceData(tx, references)
        let key: string | null = null
        try {
          key = (
            await prepareScenario(input, {
              referenceData: scoped.referenceData,
              modelPerformance: tx.modelPerformanceSnapshots,
              ...(context.actor.kind === 'user'
                ? {
                    performanceContext: {
                      organizationId: revision.organizationId,
                      actorUserId: context.actor.userId,
                    },
                  }
                : {}),
              hasher: this.dependencies.hasher,
              ...hardwareSourcesOf(this.dependencies),
            })
          ).record.runId
        } catch {
          /* 입력 준비 실패도 계산 실행 이력으로 남긴다. */
        }
        if (key !== null) {
          const existing = await tx.runs.findCompletedByKey(
            revision.organizationId,
            revision.id,
            key,
          )
          if (existing !== null) return { run: await calculationRunDto(tx, existing), reused: true }
        }
        if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
        const run = await new CalculateRevision({
          ...this.dependencies,
          ...scoped,
          modelPerformance: tx.modelPerformanceSnapshots,
          performanceContext: {
            organizationId: revision.organizationId,
            actorUserId: context.actor.userId,
          },
        }).execute({
          id: this.dependencies.ids.next(),
          organizationId: revision.organizationId,
          revisionId: revision.id,
          input,
          references,
          requestedBy: context.actor.userId,
          requestId: context.requestId,
          createdAt: context.now,
        })
        assertQuota('storageBytesPerOrganization', usage.storedBytes, run.resultSizeBytes ?? 0)
        await tx.runs.insert(run)
        await tx.usage.add(revision.organizationId, 0, run.resultSizeBytes ?? 0)
        return { run: await calculationRunDto(tx, run), reused: false }
      },
    )
  }
}
