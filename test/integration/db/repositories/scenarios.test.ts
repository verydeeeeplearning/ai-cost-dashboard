import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleScenarioRepository } from '@/infrastructure/db/repositories/scenario-repository'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import {
  ORG_ID,
  PROJECT_ID,
  REVISION_ID,
  SCENARIO_ID,
  SECOND_ORG_ID,
  USER_ID,
  insertRevision,
  seedProjectFoundation,
} from '../../../support/platform-project-db'

describe('시나리오 저장소', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
  })
  afterEach(async () => database.close())

  it('조직 범위와 프로젝트 범위의 커서 목록을 적용한다', async () => {
    const repository = new DrizzleScenarioRepository(database.db)
    expect(await repository.findInOrganizations(SCENARIO_ID, [])).toBeNull()
    expect(await repository.findInOrganizations(SCENARIO_ID, [SECOND_ORG_ID])).toBeNull()
    expect(await repository.findInOrganizations(SCENARIO_ID, [ORG_ID])).toMatchObject({
      name: '기준안',
    })
    const secondId = '00000000-0000-4000-8000-000000000502'
    await database.client.query(
      `insert into scenarios
       (id, organization_id, project_id, name, status, latest_revision_number, created_by, updated_at)
       values ($1, $2, $3, '둘째 기준안', 'active', 0, $4, now() + interval '1 minute')`,
      [secondId, ORG_ID, PROJECT_ID, USER_ID],
    )
    const first = await repository.listByProject(ORG_ID, PROJECT_ID, 'active', 1)
    expect(first.items.map((item) => item.id)).toEqual([secondId])
    const next = await repository.listByProject(ORG_ID, PROJECT_ID, 'active', 1, first.nextCursor)
    expect(next.items.map((item) => item.id)).toEqual([SCENARIO_ID])
    expect(await repository.countByProject(ORG_ID, PROJECT_ID)).toBe(2)
    expect(await repository.countByProject(SECOND_ORG_ID, PROJECT_ID)).toBe(0)
  })

  it('잠금 조회는 조직과 ID를 함께 확인한다', async () => {
    await database.client.query('begin')
    try {
      const repository = new DrizzleScenarioRepository(database.db, true)
      expect(await repository.lockForUpdate(SECOND_ORG_ID, SCENARIO_ID)).toBeNull()
      expect(await repository.lockForUpdate(ORG_ID, SCENARIO_ID)).toMatchObject({ id: SCENARIO_ID })
      await database.client.query('commit')
    } catch (error) {
      await database.client.query('rollback')
      throw error
    }
  })

  it('시나리오를 추가하고 최신 개정 ID를 설정한다', async () => {
    const repository = new DrizzleScenarioRepository(database.db)
    const existing = await repository.findInOrganizations(SCENARIO_ID, [ORG_ID])
    if (existing === null) throw new Error('시험 시나리오가 없다.')
    const id = '00000000-0000-4000-8000-000000000505'
    await repository.insert({ ...existing, id, name: '추가 시나리오' })
    expect(await repository.countByProject(ORG_ID, PROJECT_ID)).toBe(2)
    expect(await repository.findInOrganizations(id, [ORG_ID])).toMatchObject({
      name: '추가 시나리오',
    })
    await database.client.query('begin')
    try {
      await insertRevision(database)
      const locked = new DrizzleScenarioRepository(database.db, true)
      expect(await locked.setLatestRevision(ORG_ID, SCENARIO_ID, null, REVISION_ID, 1)).toBe(true)
      expect(await locked.setLatestRevision(ORG_ID, SCENARIO_ID, null, REVISION_ID, 1)).toBe(false)
      await database.client.query('commit')
    } catch (error) {
      await database.client.query('rollback')
      throw error
    }
    expect(await repository.findInOrganizations(SCENARIO_ID, [ORG_ID])).toMatchObject({
      latestRevisionId: REVISION_ID,
      latestRevisionNumber: 1,
    })
  })
})
