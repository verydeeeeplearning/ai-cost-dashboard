import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { IdGenerator } from '@/application/ports/id-generator'
import { checkOrganizationAccess } from '@/application/platform/access-guard'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { StoredScenario } from '@/application/platform/ports/project-repositories'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertQuota, type RevisionWriter } from '@/application/platform/revision-writer'
import type { RevisionAssumptions } from '@/domain/platform/projects/revision'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import {
  assertForkPurpose,
  normalizeScenarioName,
  type ForkPurpose,
} from '@/domain/platform/projects/scenario'
import { requireProject, withProjectTransaction } from '../projects/project-context'
import { saveResult } from '../projects/project-mappers'
import { requireScenario, requireUniqueName } from './scenario-context'

export interface ForkScenarioRequest {
  readonly sourceRevisionId: string
  readonly purpose: ForkPurpose
  readonly name: string
  readonly targetProjectId?: string
  readonly referenceReleaseId?: string
}

/** U35: 보관한 원본도 같은 조직의 활성 프로젝트에 새 시나리오로 복제한다. */
export class ForkScenario {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly ids: IdGenerator
      readonly writer: RevisionWriter
    },
  ) {}
  execute(
    context: RequestContext,
    request: ForkScenarioRequest,
    transaction?: ProjectTransactionalPorts | null,
  ) {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        if (!['copy', 'experiment', 'price_refresh'].includes(request.purpose))
          throw new PlatformError('VALIDATION_FAILED')
        const access = await checkOrganizationAccess(
          context.actor,
          'revision.read',
          request.sourceRevisionId,
          (id, ids) => tx.revisions.findInOrganizations(id, ids),
        )
        if (!access.ok) throw access.error
        const source = access.resource
        const sourceScope = await requireScenario(tx, context, source.scenarioId, 'revision.read')
        const targetId = request.targetProjectId ?? sourceScope.project.id
        if (!(await tx.projects.findInOrganizations(targetId, [source.organizationId])))
          throw new PlatformError('NOT_FOUND')
        const project = await requireProject(tx, context, targetId, 'scenario.clone', true)
        assertProjectWritable(project)
        const name = normalizeScenarioName(request.name)
        await requireUniqueName(tx, source.organizationId, targetId, name)
        assertQuota(
          'scenariosPerProject',
          await tx.scenarios.countByProject(source.organizationId, targetId),
        )
        const releaseId = request.referenceReleaseId ?? source.referenceReleaseId
        assertForkPurpose(request.purpose, source.referenceReleaseId, releaseId)
        const prepared = await this.dependencies.writer.prepare(
          {
            input: { ...(source.input as ScenarioInput), releaseId },
            note: source.note,
            assumptions: source.assumptions as RevisionAssumptions,
          },
          tx,
          {
            organizationId: source.organizationId,
            actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
            // 가격 갱신 복제는 새 가격 선택이므로 철회 상태를 확인하고, 일반 복제는 원본 버전을 유지한다.
            keptReleaseId: request.purpose === 'price_refresh' ? null : source.referenceReleaseId,
          },
        )
        const scenario: StoredScenario = {
          id: this.dependencies.ids.next(),
          organizationId: source.organizationId,
          projectId: targetId,
          name,
          status: 'active',
          latestRevisionId: null,
          latestRevisionNumber: 0,
          forkedFromRevisionId: source.id,
          forkPurpose: request.purpose,
          createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
          createdAt: context.now,
          updatedAt: context.now,
          archivedAt: null,
          archivedBy: null,
        }
        await tx.scenarios.insert(scenario)
        const saved = await this.dependencies.writer.write(
          context,
          scenario,
          prepared,
          tx,
          request.purpose === 'experiment' ? 'experiment' : 'fork',
        )
        await tx.projects.update({ ...project, updatedAt: context.now })
        await recordAuditEvent(
          context,
          {
            organizationId: source.organizationId,
            action: 'scenario.forked',
            targetId: scenario.id,
            beforeRevisionId: source.id,
            afterRevisionId: saved.revision.id,
            details: { sourceScenarioId: source.scenarioId, purpose: request.purpose },
          },
          tx.audit,
        )
        return saveResult(tx, saved)
      },
    )
  }
}
