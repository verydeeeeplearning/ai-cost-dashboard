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
import { assertProjectWritable } from '@/domain/platform/projects/project'
import { normalizeScenarioName } from '@/domain/platform/projects/scenario'
import { withProjectTransaction } from '../projects/project-context'
import { saveResult } from '../projects/project-mappers'
import { requireRevision } from '../calculations/calculation-context'
import { requireUniqueName } from '../scenarios/scenario-context'

export interface CreateExperimentRequest {
  readonly baseRevisionId: string
  readonly name: string
  readonly experiments: unknown
}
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
            input: { ...(source.input as ScenarioInput), experiments: request.experiments },
            assumptions: source.assumptions as RevisionAssumptions,
            note: '실험 설정 저장',
          },
          tx,
          {
            organizationId: project.organizationId,
            actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
            keptReleaseId: source.referenceReleaseId,
          },
        )
        const calculation = await prepareScenario(prepared.input, {
          referenceData: this.dependencies.writer.referenceDataFor(prepared, tx),
          hasher: this.dependencies.hasher,
          ...hardwareSourcesOf(this.dependencies),
        })
        const assessments = assessExperiments(prepared.input, calculation.release)
        const invalid = assessments.flatMap((item) =>
          item.status === 'invalid' ? item.issues : [],
        )
        if (invalid.length)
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
        const pendingInputs = assessments
          .filter((item) => item.status === 'needs_input')
          .map((item) => ({ experiment: item.kind, reasonCode: 'MISSING_INPUT' }))
        return {
          ...(await saveResult(tx, saved)),
          experimentId: scenario.id,
          status: pendingInputs.length ? 'needs_input' : 'calculated',
          pendingInputs,
        }
      },
    )
  }
}
