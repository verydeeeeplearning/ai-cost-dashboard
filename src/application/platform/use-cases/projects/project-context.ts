import { checkOrganizationAccess } from '@/application/platform/access-guard'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import { requireOrganization } from '../organizations/require-organization'

/** 사용자 행을 먼저 잠가 조직 사이의 하루 저장 한도와 계정 삭제의 잠금 순서를 맞춘다. */
export function withProjectTransaction<T>(
  unitOfWork: UnitOfWork<ProjectTransactionalPorts>,
  transaction: ProjectTransactionalPorts | null | undefined,
  context: RequestContext,
  mutation: boolean,
  work: (tx: ProjectTransactionalPorts) => Promise<T>,
): Promise<T> {
  const execute = async (tx: ProjectTransactionalPorts) => {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    if (mutation) {
      const user = await tx.users.findById(context.actor.userId, true)
      if (user === null || user.deletedAt !== null) throw new PlatformError('UNAUTHENTICATED')
    }
    return work(tx)
  }
  return transaction === undefined || transaction === null
    ? unitOfWork.run(execute)
    : execute(transaction)
}

export async function requireProject(
  tx: ProjectTransactionalPorts,
  context: RequestContext,
  id: string,
  action: PlatformAction,
  lock = false,
) {
  const decision = await checkOrganizationAccess(context.actor, action, id, (targetId, ids) =>
    tx.projects.findInOrganizations(targetId, ids),
  )
  if (!decision.ok) throw decision.error
  await requireOrganization(tx, context, decision.resource.organizationId, action, lock)
  const project = lock
    ? await tx.projects.lockForUpdate(decision.resource.organizationId, id)
    : decision.resource
  if (project === null) throw new PlatformError('NOT_FOUND')
  return project
}

export function requirePage(limit: number, status?: string): void {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (status !== undefined && !['active', 'archived', 'all'].includes(status))
  )
    throw new PlatformError('VALIDATION_FAILED')
}

export function archiveReason(reason?: string): string | null {
  if (reason !== undefined && (typeof reason !== 'string' || reason.length > 500))
    throw new PlatformError('VALIDATION_FAILED')
  return reason?.trim() || null
}
