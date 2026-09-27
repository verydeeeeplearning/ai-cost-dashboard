import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleProjectRepository } from '@/infrastructure/db/repositories/project-repository'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import {
  ORG_ID,
  PROJECT_ID,
  SECOND_ORG_ID,
  USER_ID,
  seedProjectFoundation,
} from '../../../support/platform-project-db'

describe('프로젝트 저장소', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
  })
  afterEach(async () => database.close())

  it('조직 범위 조회와 커서 목록에서 다른 조직을 제외한다', async () => {
    const repository = new DrizzleProjectRepository(database.db)
    expect(await repository.findInOrganizations(PROJECT_ID, [])).toBeNull()
    expect(await repository.findInOrganizations(PROJECT_ID, [SECOND_ORG_ID])).toBeNull()
    expect(await repository.findInOrganizations(PROJECT_ID, [ORG_ID])).toMatchObject({
      name: '계획',
    })
    const secondId = '00000000-0000-4000-8000-000000000402'
    await database.client.query(
      `insert into projects
       (id, organization_id, name, default_currency, status, created_by, updated_at)
       values ($1, $2, '둘째 계획', 'USD', 'active', $3, now() + interval '1 minute')`,
      [secondId, ORG_ID, USER_ID],
    )
    const first = await repository.listByOrganization(ORG_ID, 'active', 1)
    expect(first.items.map((item) => item.id)).toEqual([secondId])
    expect(first.nextCursor).not.toBeNull()
    const next = await repository.listByOrganization(ORG_ID, 'active', 1, first.nextCursor)
    expect(next.items.map((item) => item.id)).toEqual([PROJECT_ID])
    expect(await repository.countByOrganization(ORG_ID)).toBe(2)
    expect(await repository.countByOrganization(SECOND_ORG_ID)).toBe(0)
  })

  it('행 잠금은 트랜잭션 안의 저장소에서만 허용한다', async () => {
    await expect(
      new DrizzleProjectRepository(database.db).lockForUpdate(ORG_ID, PROJECT_ID),
    ).rejects.toThrow()
    await database.client.query('begin')
    try {
      expect(
        await new DrizzleProjectRepository(database.db, true).lockForUpdate(ORG_ID, PROJECT_ID),
      ).toMatchObject({ id: PROJECT_ID })
      await database.client.query('commit')
    } catch (error) {
      await database.client.query('rollback')
      throw error
    }
  })

  it('1밀리초 안에서 시각이 다른 두 프로젝트도 커서에서 건너뛰지 않는다', async () => {
    const repository = new DrizzleProjectRepository(database.db)
    const secondId = '00000000-0000-4000-8000-000000000403'
    await database.client.query(
      `update projects set updated_at = '2026-09-28T06:00:00.000001Z' where id = $1`,
      [PROJECT_ID],
    )
    await database.client.query(
      `insert into projects
       (id, organization_id, name, default_currency, status, created_by, updated_at)
       values ($1, $2, '마이크로초', 'USD', 'active', $3, '2026-09-28T06:00:00.000002Z')`,
      [secondId, ORG_ID, USER_ID],
    )
    const first = await repository.listByOrganization(ORG_ID, 'active', 1)
    expect(first.items[0]?.id).toBe(secondId)
    const next = await repository.listByOrganization(ORG_ID, 'active', 1, first.nextCursor)
    expect(next.items[0]?.id).toBe(PROJECT_ID)
  })

  it('커서의 시각과 ID 형식이 다르면 입력 오류로 거부한다', async () => {
    const repository = new DrizzleProjectRepository(database.db)
    const wrongTypes = Buffer.from(JSON.stringify([1, 2])).toString('base64url')
    await expect(
      repository.listByOrganization(ORG_ID, 'active', 1, wrongTypes),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })

  it('프로젝트를 추가하고 조직 범위 개수에 포함한다', async () => {
    const repository = new DrizzleProjectRepository(database.db)
    const existing = await repository.findInOrganizations(PROJECT_ID, [ORG_ID])
    if (existing === null) throw new Error('시험 프로젝트가 없다.')
    const id = '00000000-0000-4000-8000-000000000404'
    await repository.insert({ ...existing, id, name: '새 계획' })
    expect(await repository.countByOrganization(ORG_ID)).toBe(2)
    expect(await repository.findInOrganizations(id, [ORG_ID])).toMatchObject({ name: '새 계획' })
  })
})
