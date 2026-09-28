import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type { CalculationRunDto } from '@/application/platform/dtos/calculations'
import { checkOrganizationAccess } from '@/application/platform/access-guard'
import { PlatformError } from '@/application/platform/platform-errors'
import type { StoredRun } from '@/application/platform/ports/project-repositories'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import type { CalculationManifest } from '@/domain/platform/calculations/manifest'
import { projectUserRef, runSummary } from '../projects/project-mappers'
import { requireScenario } from '../scenarios/scenario-context'

export async function requireRevision(
  tx: ProjectTransactionalPorts,
  context: RequestContext,
  id: string,
  action: PlatformAction,
  lock = false,
) {
  const access = await checkOrganizationAccess(context.actor, action, id, (target, ids) =>
    tx.revisions.findInOrganizations(target, ids),
  )
  if (!access.ok) throw access.error
  const parents = await requireScenario(tx, context, access.resource.scenarioId, action, lock)
  return { revision: access.resource, ...parents }
}

export async function requireRun(
  tx: ProjectTransactionalPorts,
  context: RequestContext,
  id: string,
) {
  const access = await checkOrganizationAccess(
    context.actor,
    'calculation.read',
    id,
    (target, ids) => tx.runs.findInOrganizations(target, ids),
  )
  if (!access.ok) throw access.error
  return {
    run: access.resource,
    ...(await requireRevision(tx, context, access.resource.revisionId, 'calculation.read')),
  }
}

export async function calculationRunDto(
  tx: ProjectTransactionalPorts,
  run: StoredRun,
): Promise<CalculationRunDto> {
  return {
    ...runSummary(run),
    revisionId: run.revisionId,
    manifest: run.manifest as CalculationManifest,
    resultHash: run.resultHash,
    durationMs: run.durationMs,
    requestedBy: await projectUserRef(tx, run.requestedBy),
  }
}

export function completedDocument(run: StoredRun): ResultDocumentDto {
  if (run.status !== 'completed' || run.resultDocument === null)
    throw new PlatformError('RUN_FAILED', undefined, { status: 409 })
  return run.resultDocument as ResultDocumentDto
}
