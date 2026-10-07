import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseEvidenceWriteAccessReader } from '@/application/enterprise/ports/evidence-write-access-reader'
import type { EnterpriseCurrentActor } from '@/application/enterprise/ports/current-access-reader'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import { authorize, type Actor } from '@/domain/platform/access/authorize'
import type { PlatformDatabase } from './platform-database'
import { DrizzleEnterpriseCurrentAccessReader } from './enterprise-current-access-reader'

export class DrizzleEnterpriseEvidenceAccessReader implements EnterpriseEvidenceWriteAccessReader {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}
  async requireEvidenceWrite(
    actor: Actor,
    context: EnterpriseEvidenceContext,
  ): Promise<EnterpriseCurrentActor> {
    if (!this.inWriteTransaction)
      throw new Error('권리 검토의 현재 권한은 쓰기 트랜잭션에서 검사합니다.')
    if (context.scope === 'organization') {
      const current = await new DrizzleEnterpriseCurrentAccessReader(
        this.database,
        true,
      ).requireWriteAccess({
        actor,
        organizationId: context.organizationId,
        action: 'enterprise.write',
      })
      if (
        !authorize(current, 'membership.manage', {
          kind: 'organization',
          organizationId: context.organizationId,
        }).allowed
      )
        throw new PlatformError('FORBIDDEN')
      return current
    }
    if (actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const users = await this.database.execute(
        sql`select id,email,deleted_at from users where id=${actor.userId} for no key update`,
      ),
      user = users.rows[0]
    if (user === undefined || user.deleted_at !== null) throw new PlatformError('UNAUTHENTICATED')
    const roles = await this.database.execute(
      sql`select role from platform_roles where user_id=${actor.userId} for update`,
    )
    if (!roles.rows.some((row) => row.role === 'price_publisher'))
      throw new PlatformError('FORBIDDEN')
    return {
      kind: 'user',
      userId: String(user.id),
      verifiedEmail: user.email as string | null,
      memberships: [],
      platformRoles: ['price_publisher'],
    }
  }
}
