import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  PlatformRoleListDto,
  PlatformRoleQuery,
  PlatformRoleUserDto,
} from '@/application/platform/dtos/platform-roles'
import type { StoredUser } from '@/application/platform/ports/repositories'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  requiredPermission,
  type PlatformAction,
} from '@/domain/platform/access/required-permission'
import { normalizeInvitationEmail } from '@/domain/platform/organizations/invitation'
import { withIdentityTransaction } from '../organizations/with-identity-transaction'

/** 역할 변경과 계정 삭제가 같은 사용자 잠금을 사용한다. 2명은 ID 순서로 잠근다. */
export async function requirePlatformRole(
  tx: IdentityTransactionalPorts,
  context: RequestContext,
  action: PlatformAction,
  targetUserId?: string,
): Promise<StoredUser | null> {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  const actorUserId = context.actor.userId.toLowerCase()
  targetUserId = targetUserId?.toLowerCase()
  const requirement = requiredPermission(action)
  if (requirement.kind !== 'platform_role') throw new PlatformError('INTEGRITY_VIOLATION')
  const users = new Map<string, StoredUser | null>()
  const ids = [
    ...new Set([actorUserId, ...(targetUserId === undefined ? [] : [targetUserId])]),
  ].sort()
  for (const id of ids) users.set(id, await tx.users.findById(id, true))
  const current = users.get(actorUserId)
  if (current === null || current === undefined || current.deletedAt !== null)
    throw new PlatformError('UNAUTHENTICATED')
  const roles = await tx.platformRoles.listByUser(current.id)
  if (!roles.some((row) => row.role === requirement.role)) throw new PlatformError('FORBIDDEN')
  if (targetUserId === undefined) return null
  const target = users.get(targetUserId)
  if (target === null || target === undefined || target.deletedAt !== null)
    throw new PlatformError('NOT_FOUND')
  return target
}

async function dto(tx: IdentityTransactionalPorts, user: StoredUser): Promise<PlatformRoleUserDto> {
  return {
    user: { id: user.id, email: user.email, displayName: user.displayName },
    roles: (await tx.platformRoles.listByUser(user.id)).map((row) => ({
      role: row.role,
      source: row.source,
      grantedBy: row.grantedBy,
      grantedAt: row.grantedAt.toISOString(),
    })),
  }
}

interface RoleChange {
  readonly role: string
  readonly reason: string
}

async function change(
  tx: IdentityTransactionalPorts,
  context: RequestContext,
  userId: string,
  input: RoleChange,
  grant: boolean,
): Promise<PlatformRoleUserDto> {
  userId = userId.toLowerCase()
  const target = await requirePlatformRole(
    tx,
    context,
    grant ? 'platform_role.grant' : 'platform_role.revoke',
    userId,
  )
  if (target === null || context.actor.kind !== 'user')
    throw new PlatformError('INTEGRITY_VIOLATION')
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (input.role !== 'price_publisher' || reason.length < 1 || reason.length > 500)
    throw new PlatformError(
      'VALIDATION_FAILED',
      '가격 발행자 역할과 1~500자의 변경 사유를 입력한다.',
    )
  const before = (await tx.platformRoles.listByUser(userId)).find(
    (row) => row.role === 'price_publisher',
  )
  const changed = grant ? before === undefined : before?.source === 'admin'
  if (changed) {
    if (grant)
      await tx.platformRoles.grant(
        userId,
        'price_publisher',
        'admin',
        context.actor.userId,
        context.now,
      )
    else await tx.platformRoles.revoke(userId, 'price_publisher', 'admin')
    await recordAuditEvent(
      context,
      {
        organizationId: null,
        action: grant ? 'platform_role.granted' : 'platform_role.revoked',
        targetId: userId,
        reason,
        details: { role: 'price_publisher', source: 'admin' },
      },
      tx.audit,
    )
  }
  return dto(tx, target)
}

export class GrantPricePublisher {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}
  execute(
    context: RequestContext,
    userId: string,
    input: RoleChange,
    transaction?: IdentityTransactionalPorts | null,
  ): Promise<PlatformRoleUserDto> {
    return withIdentityTransaction(this.unitOfWork, transaction, (tx) =>
      change(tx, context, userId, input, true),
    )
  }
}

export class RevokePricePublisher {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}
  execute(
    context: RequestContext,
    userId: string,
    input: RoleChange,
    transaction?: IdentityTransactionalPorts | null,
  ): Promise<PlatformRoleUserDto> {
    return withIdentityTransaction(this.unitOfWork, transaction, (tx) =>
      change(tx, context, userId, input, false),
    )
  }
}

/** 등록한 앱 사용자만 정확한 이메일이나 ID로 조회한다. 검색어는 감사와 로그에 기록하지 않는다. */
export class ListPlatformRoles {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}
  execute(context: RequestContext, query: PlatformRoleQuery): Promise<PlatformRoleListDto> {
    return this.unitOfWork.run(async (tx) => {
      await requirePlatformRole(tx, context, 'platform_role.list')
      if ((query.userId === undefined) === (query.email === undefined))
        throw new PlatformError('VALIDATION_FAILED', '사용자 ID 또는 정확한 이메일 1개를 입력한다.')
      if (
        query.email !== undefined &&
        (query.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query.email.trim()))
      )
        throw new PlatformError('VALIDATION_FAILED', '정확한 이메일 주소를 입력한다.')
      const users =
        query.userId === undefined
          ? await tx.users.listByEmail(normalizeInvitationEmail(query.email!))
          : [await tx.users.findById(query.userId.toLowerCase())].filter(
              (user): user is StoredUser => user !== null,
            )
      const matches = users
        .filter(
          (user) =>
            user.deletedAt === null && (query.cursor === undefined || user.id > query.cursor),
        )
        .sort((a, b) => a.id.localeCompare(b.id))
      const page = matches.slice(0, 20)
      return {
        items: await Promise.all(page.map((user) => dto(tx, user))),
        nextCursor: matches.length > 20 ? page[19]!.id : null,
      }
    })
  }
}
