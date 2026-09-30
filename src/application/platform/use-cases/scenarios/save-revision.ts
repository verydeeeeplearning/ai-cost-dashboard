import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  matchesClient,
  type RevisionInputRequest,
  type RevisionWriter,
} from '@/application/platform/revision-writer'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import {
  assertExpectedRevision,
  assertScenarioWritable,
  RevisionConflictError,
} from '@/domain/platform/projects/scenario'
import { withProjectTransaction } from '../projects/project-context'
import { projectUserRef, saveResult } from '../projects/project-mappers'
import { requireScenario } from './scenario-context'

/** U32: 예상 개정과 입력 해시를 확인하고, 바뀐 입력만 새 불변 개정으로 저장한다. */
export class SaveRevision {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly writer: RevisionWriter
    },
  ) {}
  execute(
    context: RequestContext,
    id: string,
    request: RevisionInputRequest & { readonly expectedRevisionId: string },
    transaction?: ProjectTransactionalPorts | null,
  ) {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        const { scenario, project } = await requireScenario(
          tx,
          context,
          id,
          'scenario.revise',
          true,
        )
        assertProjectWritable(project)
        assertScenarioWritable(scenario)
        const latest =
          scenario.latestRevisionId === null
            ? null
            : await tx.revisions.findInOrganizations(scenario.latestRevisionId, [
                project.organizationId,
              ])
        if (latest === null) throw new PlatformError('INTEGRITY_VIOLATION')
        try {
          assertExpectedRevision(request.expectedRevisionId, {
            id: latest.id,
            number: latest.number,
            savedBy: latest.createdBy,
            savedAt: latest.createdAt.toISOString(),
          })
        } catch (error) {
          if (!(error instanceof RevisionConflictError)) throw error
          throw new PlatformError('REVISION_CONFLICT', undefined, {
            details: {
              latestRevisionId: latest.id,
              latestRevisionNumber: latest.number,
              savedBy: await projectUserRef(tx, latest.createdBy),
              savedAt: latest.createdAt.toISOString(),
            },
          })
        }
        const prepared = await this.dependencies.writer.prepare(request, tx, {
          organizationId: project.organizationId,
          actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
          keptReleaseId: latest.referenceReleaseId,
        })
        if (prepared.inputHash === latest.inputHash) {
          const run = (await tx.runs.listByRevision(project.organizationId, latest.id))[0]
          if (run === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
          return saveResult(
            tx,
            { scenario, revision: latest, run, matchesClient: matchesClient(run, prepared.client) },
            true,
          )
        }
        const saved = await this.dependencies.writer.write(context, scenario, prepared, tx)
        await tx.projects.update({ ...project, updatedAt: context.now })
        return saveResult(tx, saved)
      },
    )
  }
}
