import { sql, type SQL } from 'drizzle-orm'
import type { CatalogReadContext } from '@/application/platform/ports/catalog-metadata'

export function catalogScopeKey(context: CatalogReadContext): string {
  return context.kind === 'public' ? 'public' : 'org:' + context.organizationId.toLowerCase()
}

export function catalogActorIsActive(context: CatalogReadContext): SQL {
  if (context.kind === 'public') return sql`true`
  return sql`exists (
    select 1 from memberships as cm join users as cu on cu.id=cm.user_id
    where cm.organization_id=${context.organizationId} and cm.user_id=${context.actorUserId}
      and cm.status='active' and cu.deleted_at is null
  )`
}

/** 현재 조직 자격을 SQL에서 다시 확인한 뒤 원문과 캐시를 읽는다. */
export function catalogScopeFilter(context: CatalogReadContext, alias: string): SQL {
  const table = sql.identifier(alias)
  if (context.kind === 'public') return sql`${table}.scope='public'`
  return sql`
    ${table}.scope='organization' and ${table}.organization_id=${context.organizationId}
    and ${catalogActorIsActive(context)}
  `
}
