import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Hasher } from '@/application/ports/hasher'
import type { RevisionAssumptions } from '@/domain/platform/projects/revision'
import type { OptimizationExperimentDto } from '@/application/platform/dtos/budgets'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { assertQuota, type RevisionWriter } from '@/application/platform/revision-writer'
import { hardwareSourcesOf, type HardwareSources } from '@/application/scenario/hardware-references'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { assessExperiments } from '@/application/scenario/experiment-settings'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import { normalizeScenarioName } from '@/domain/platform/projects/scenario'
import { withProjectTransaction } from '../projects/project-context'
import { saveResult } from '../projects/project-mappers'
import { requireRevision } from '../calculations/calculation-context'
import { requireUniqueName } from '../scenarios/scenario-context'

export type CreateExperimentRequest = {
  readonly baseRevisionId: string
  readonly name: string
  readonly experiments: unknown
} & (
  | { readonly mode?: 'preview' }
  | {
      readonly mode: 'adopt'
      readonly expectedInputHash: string
      readonly expectedPreviewHash: string
    }
)
export class CreateOptimizationExperiment {
  constructor(
    private readonly dependencies: HardwareSources & {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly ids: IdGenerator
      readonly writer: RevisionWriter
      readonly hasher: Hasher
    },
  ) {}
  execute(
    context: RequestContext,
    request: CreateExperimentRequest,
    transaction?: ProjectTransactionalPorts | null,
  ): Promise<OptimizationExperimentDto> {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        const {
          revision: source,
          scenario: original,
          project,
        } = await requireRevision(tx, context, request.baseRevisionId, 'scenario.clone', true)
        assertProjectWritable(project)
        const name = normalizeScenarioName(request.name)
        await requireUniqueName(tx, project.organizationId, project.id, name)
        assertQuota(
          'scenariosPerProject',
          await tx.scenarios.countByProject(project.organizationId, project.id),
        )
        const prepared = await this.dependencies.writer.prepare(
          {
            input:
              request.mode === 'adopt'
                ? {
                    ...(source.input as ScenarioInput),
                    schemaVersion: 6,
                    adoptedImprovements: request.experiments,
                  }
                : { ...(source.input as ScenarioInput), experiments: request.experiments },
            assumptions: source.assumptions as RevisionAssumptions,
            note: request.mode === 'adopt' ? '개선안 채택' : '실험 설정 저장',
          },
          tx,
          {
            organizationId: project.organizationId,
            actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
            keptReleaseId: source.referenceReleaseId,
          },
        )
        const dependencies = {
          referenceData: this.dependencies.writer.referenceDataFor(prepared, tx),
          hasher: this.dependencies.hasher,
          ...hardwareSourcesOf(this.dependencies),
          modelPerformance: tx.modelPerformanceSnapshots,
          ...(context.actor.kind === 'user'
            ? {
                performanceContext: {
                  organizationId: project.organizationId,
                  actorUserId: context.actor.userId,
                },
              }
            : {}),
        }
        if (request.mode === 'adopt') {
          const adopted = await new AdoptImprovements(dependencies).execute(
            source.input as ScenarioInput,
            {
              mode: 'adopt',
              rules: prepared.input.adoptedImprovements ?? {},
              inputHash: request.expectedInputHash,
              previewHash: request.expectedPreviewHash,
            },
          )
          if (!adopted.ok)
            throw new PlatformError('INVALID_SCENARIO', adopted.error.message, {
              fieldErrors: adopted.error.issues,
            })
        }
        const calculation = await prepareScenario(prepared.input, dependencies)
        const assessments = assessExperiments(
          prepared.input,
          calculation.release,
          calculation.model.options,
        )
        const invalid = assessments.flatMap((item) =>
          item.status === 'invalid' ? item.issues : [],
        )
        if (request.mode !== 'adopt' && invalid.length)
          throw new PlatformError('INVALID_SCENARIO', undefined, { fieldErrors: invalid })
        const scenario = {
          id: this.dependencies.ids.next(),
          organizationId: project.organizationId,
          projectId: project.id,
          name,
          status: 'active' as const,
          latestRevisionId: null,
          latestRevisionNumber: 0,
          forkedFromRevisionId: source.id,
          forkPurpose: 'experiment' as const,
          createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
          createdAt: context.now,
          updatedAt: context.now,
          archivedBy: null,
          archivedAt: null,
        }
        await tx.scenarios.insert(scenario)
        const saved = await this.dependencies.writer.write(
          context,
          scenario,
          prepared,
          tx,
          'experiment',
        )
        await tx.projects.update({ ...project, updatedAt: context.now })
        await recordAuditEvent(
          context,
          {
            organizationId: project.organizationId,
            action: 'scenario.forked',
            targetId: scenario.id,
            beforeRevisionId: source.id,
            afterRevisionId: saved.revision.id,
            details: { sourceScenarioId: original.id, purpose: 'experiment' },
          },
          tx.audit,
        )
        const pendingInputs = (request.mode === 'adopt' ? [] : assessments)
          .filter((item) => item.status === 'needs_input')
          .map((item) => ({ experiment: item.kind, reasonCode: 'MISSING_INPUT' }))
        return {
          ...(await saveResult(tx, saved)),
          experimentId: scenario.id,
          status:
            saved.run.status === 'failed'
              ? 'failed'
              : pendingInputs.length
                ? 'needs_input'
                : 'calculated',
          pendingInputs,
        }
      },
    )
  }
}
