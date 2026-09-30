import { ApplicationError } from '@/application/errors'
import type { IdGenerator } from '@/application/ports/id-generator'
import type {
  ImportRequest,
  ImportResultDto,
  ImportItemDto,
} from '@/application/platform/dtos/imports'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  RevisionWriter,
  assertQuota,
  type PreparedRevisionInput,
} from '@/application/platform/revision-writer'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import { normalizeScenarioName } from '@/domain/platform/projects/scenario'
import { requireProject, withProjectTransaction } from '../projects/project-context'

type PreparedItem =
  | { readonly clientId: string; readonly name: string; readonly prepared: PreparedRevisionInput }
  | { readonly invalid: ImportItemDto }
export interface PreparedImport {
  readonly projectId: string
  readonly items: readonly PreparedItem[]
}
export class ImportBrowserScenarios {
  constructor(
    private readonly d: {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly writer: RevisionWriter
      readonly ids: IdGenerator
    },
  ) {}
  async prepare(
    context: RequestContext,
    projectId: string,
    request: ImportRequest,
  ): Promise<PreparedImport> {
    if (
      request.items.length < 1 ||
      request.items.length > 50 ||
      new Set(request.items.map((i) => i.clientId)).size !== request.items.length
    )
      throw new PlatformError('VALIDATION_FAILED', undefined, {
        fieldErrors: [
          {
            path: 'items',
            code: 'VALIDATION_FAILED',
            message: '서로 다른 항목 1~50개를 선택한다.',
          },
        ],
      })
    return withProjectTransaction(this.d.unitOfWork, null, context, false, async (tx) => {
      const project = await requireProject(tx, context, projectId, 'scenario.import')
      assertProjectWritable(project)
      const items: PreparedItem[] = []
      for (const item of request.items) {
        try {
          const name = normalizeScenarioName(item.name)
          const prepared = await this.d.writer.prepare({ input: item.scenario }, tx, {
            organizationId: project.organizationId,
            actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
            keptReleaseId: null,
          })
          items.push({ clientId: item.clientId, name, prepared })
        } catch (error) {
          if (
            error instanceof PlatformError &&
            [
              'INVALID_SCENARIO',
              'UNSUPPORTED_SCHEMA_VERSION',
              'VALIDATION_FAILED',
              'RELEASE_NOT_FOUND',
            ].includes(error.code)
          )
            items.push({
              invalid: {
                clientId: item.clientId,
                status: 'invalid',
                errorCode: error.code,
                fieldErrors: error.fieldErrors,
              },
            })
          else if (error instanceof PlatformDomainError && error.code === 'VALIDATION_FAILED')
            items.push({
              invalid: {
                clientId: item.clientId,
                status: 'invalid',
                errorCode: error.code,
                fieldErrors: [{ path: 'name', code: error.code, message: error.message }],
              },
            })
          else if (error instanceof ApplicationError && error.code === 'INVALID_SCENARIO')
            items.push({
              invalid: {
                clientId: item.clientId,
                status: 'invalid',
                errorCode: error.code,
                fieldErrors: error.issues,
              },
            })
          else throw error
        }
      }
      return { projectId, items }
    })
  }
  async execute(
    context: RequestContext,
    projectId: string,
    request: ImportRequest,
    transaction?: ProjectTransactionalPorts | null,
    prepared?: PreparedImport,
  ): Promise<ImportResultDto> {
    const batch = prepared ?? (await this.prepare(context, projectId, request))
    if (batch.projectId !== projectId) throw new PlatformError('VALIDATION_FAILED')
    return withProjectTransaction(this.d.unitOfWork, transaction, context, true, async (tx) => {
      const project = await requireProject(tx, context, projectId, 'scenario.import', true)
      assertProjectWritable(project)
      const results: ImportItemDto[] = []
      for (const item of batch.items) {
        if ('invalid' in item) {
          results.push(item.invalid)
          continue
        }
        const duplicate = await tx.revisions.findInProjectByInputHash(
          project.organizationId,
          projectId,
          item.prepared.inputHash,
        )
        if (duplicate) {
          results.push({
            clientId: item.clientId,
            status: 'duplicate',
            existingScenarioId: duplicate.scenarioId,
            revisionId: duplicate.revisionId,
          })
          continue
        }
        assertQuota(
          'scenariosPerProject',
          await tx.scenarios.countByProject(project.organizationId, projectId),
        )
        let name = item.name,
          number = 2
        while (await tx.scenarios.findActiveByName(project.organizationId, projectId, name)) {
          const suffix = ` (${number++})`
          name = item.name.slice(0, 100 - suffix.length) + suffix
        }
        const scenario = {
          id: this.d.ids.next(),
          organizationId: project.organizationId,
          projectId,
          name,
          status: 'active' as const,
          latestRevisionId: null,
          latestRevisionNumber: 0,
          forkedFromRevisionId: null,
          forkPurpose: null,
          createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
          createdAt: context.now,
          updatedAt: context.now,
          archivedBy: null,
          archivedAt: null,
        }
        await tx.scenarios.insert(scenario)
        const saved = await this.d.writer.write(context, scenario, item.prepared, tx, 'import')
        results.push({
          clientId: item.clientId,
          status: 'created',
          scenarioId: scenario.id,
          revisionId: saved.revision.id,
          finalName: name,
        })
      }
      const counts = {
        created: results.filter((r) => r.status === 'created').length,
        duplicates: results.filter((r) => r.status === 'duplicate').length,
        invalid: results.filter((r) => r.status === 'invalid').length,
      }
      if (counts.created) await tx.projects.update({ ...project, updatedAt: context.now })
      await recordAuditEvent(
        context,
        {
          organizationId: project.organizationId,
          action: 'scenarios.imported',
          targetId: projectId,
          details: counts,
        },
        tx.audit,
      )
      return { results, ...counts }
    })
  }
}
