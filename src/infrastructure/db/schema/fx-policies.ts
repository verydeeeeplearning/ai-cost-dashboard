import { sql } from 'drizzle-orm'
import { check, foreignKey, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { referenceRevisions } from './publication'

/**
 * 조직의 기본 환율 정책이다(2C 6-3). 포인터는 새 입력의 기본값만 정하며, 저장한 입력·승인·manifest는 선택한 fx 개정
 * ID를 그대로 사용한다. 개정 ID와 범위 키의 복합 외래키와 범위 검사로 공개 개정 또는 같은 조직의 개정만 저장하고,
 * fx 종류는 마이그레이션의 트리거가 확인한다. generation은 정책을 바꿀 때마다 1 증가한다.
 */
export const organizationFxPolicies = pgTable(
  'organization_fx_policies',
  {
    organizationId: uuid('organization_id')
      .primaryKey()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    fxRevisionId: uuid('fx_revision_id'),
    fxScopeKey: text('fx_scope_key'),
    generation: integer('generation').notNull(),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'fk_organization_fx_policies_revision',
      columns: [table.fxRevisionId, table.fxScopeKey],
      foreignColumns: [referenceRevisions.id, referenceRevisions.scopeKey],
    }).onDelete('restrict'),
    check(
      'ck_organization_fx_policies_scope',
      sql`(${table.fxRevisionId} is null and ${table.fxScopeKey} is null) or (${table.fxRevisionId} is not null and ${table.fxScopeKey} in ('public', 'org:' || ${table.organizationId}::text))`,
    ),
    check('ck_organization_fx_policies_generation', sql`${table.generation} > 0`),
  ],
)
