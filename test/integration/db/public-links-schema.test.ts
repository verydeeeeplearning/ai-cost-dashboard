import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { seedBudgetFoundation } from '../../support/platform-budget-db'
import { ORG_ID, REVISION_ID, USER_ID } from '../../support/platform-project-db'
import { SECOND_ORG_ID as OTHER_ORG_ID } from '../../support/platform-db'
import { DrizzlePublicLinkRepository } from '@/infrastructure/db/repositories/public-link-repository'

describe('공개 링크 스키마와 저장소', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedBudgetFoundation(database)
  })
  afterEach(async () => database.close())
  const row = () => ({
    id: randomUUID(),
    organizationId: ORG_ID,
    revisionId: REVISION_ID,
    tokenHash: 'a'.repeat(64),
    createdBy: USER_ID,
    createdAt: new Date('2026-09-28T00:00:00Z'),
    revokedBy: null,
    revokedAt: null,
  })
  it('해시는 고유하고, 다른 조직의 개정본을 참조할 수 없다', async () => {
    const repo = new DrizzlePublicLinkRepository(database.db)
    await repo.insert(row())
    await expect(repo.insert(row())).rejects.toMatchObject({ cause: { code: '23505' } })
    await expect(
      repo.insert({ ...row(), organizationId: OTHER_ORG_ID, tokenHash: 'b'.repeat(64) }),
    ).rejects.toMatchObject({ cause: { code: '23503' } })
    await expect(repo.insert({ ...row(), tokenHash: 'plain-token' })).rejects.toMatchObject({
      cause: { code: '23514' },
    })
  })
  it.each([
    "update public_links set token_hash = repeat('b',64)",
    'update public_links set created_at=now()',
    'delete from public_links',
    'truncate public_links',
  ])('%s 요청을 거부한다', async (sql) => {
    await new DrizzlePublicLinkRepository(database.db).insert(row())
    await expect(database.client.query(sql)).rejects.toMatchObject({
      code: sql.startsWith('truncate') ? 'P0001' : '55000',
    })
  })
  it('첫 폐기만 허용하고, 폐기한 토큰 해시 조회는 없다', async () => {
    const repo = new DrizzlePublicLinkRepository(database.db),
      link = row()
    await repo.insert(link)
    expect(await repo.findActiveByHash(link.tokenHash)).toMatchObject({ id: link.id })
    expect(await repo.countActive(ORG_ID, REVISION_ID)).toBe(1)
    expect(await repo.findInOrganizations(link.id, [OTHER_ORG_ID])).toBeNull()
    expect(await repo.revoke({ ...link, revokedBy: USER_ID, revokedAt: new Date() })).toBe(true)
    expect(await repo.findActiveByHash(link.tokenHash)).toBeNull()
    expect(await repo.revoke({ ...link, revokedBy: USER_ID, revokedAt: new Date() })).toBe(false)
    expect(await repo.countActive(ORG_ID, REVISION_ID)).toBe(0)
    expect(await repo.listByRevision(ORG_ID, REVISION_ID)).toHaveLength(1)
    expect((await repo.listByOrganization(ORG_ID, 'all', 1)).items).toHaveLength(1)
  })
})
