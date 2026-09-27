import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleRevisionRepository } from '@/infrastructure/db/repositories/revision-repository'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import {
  ORG_ID,
  REVISION_ID,
  SCENARIO_ID,
  SECOND_ORG_ID,
  USER_ID,
  insertRevision,
  seedProjectFoundation,
} from '../../../support/platform-project-db'

describe('개정본 저장소', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
    await insertRevision(database)
  })
  afterEach(async () => database.close())

  it('조직 범위 조회와 개정 번호 커서를 적용한다', async () => {
    const repository = new DrizzleRevisionRepository(database.db)
    expect(await repository.findInOrganizations(REVISION_ID, [])).toBeNull()
    expect(await repository.findInOrganizations(REVISION_ID, [SECOND_ORG_ID])).toBeNull()
    expect(await repository.findInOrganizations(REVISION_ID, [ORG_ID])).toMatchObject({ number: 1 })
    const secondId = '00000000-0000-4000-8000-000000000602'
    await database.client.query(
      `insert into scenario_revisions
       (id, organization_id, scenario_id, number, parent_revision_id, input,
        input_schema_version, input_hash, input_size_bytes, reference_release_id,
        assumptions, source, created_by, request_id)
       values ($1, $2, $3, 2, $4, '{}'::jsonb, 3, repeat('d', 64), 2,
               'release-one', '{}'::jsonb, 'editor', $5, 'request-two')`,
      [secondId, ORG_ID, SCENARIO_ID, REVISION_ID, USER_ID],
    )
    const first = await repository.listByScenario(ORG_ID, SCENARIO_ID, 1)
    expect(first.items.map((item) => item.number)).toEqual([2])
    const next = await repository.listByScenario(ORG_ID, SCENARIO_ID, 1, first.nextCursor)
    expect(next.items.map((item) => item.number)).toEqual([1])
    expect(await repository.countCreatedBySince(USER_ID, new Date(Date.now() - 86_400_000))).toBe(2)
  })

  it('개정 번호가 아닌 커서를 입력 오류로 거부한다', async () => {
    const repository = new DrizzleRevisionRepository(database.db)
    const wrongType = Buffer.from(JSON.stringify(['one'])).toString('base64url')
    await expect(
      repository.listByScenario(ORG_ID, SCENARIO_ID, 1, wrongType),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })

  it('불변 개정본을 추가하고 하루 저장 수에 포함한다', async () => {
    const repository = new DrizzleRevisionRepository(database.db)
    const existing = await repository.findInOrganizations(REVISION_ID, [ORG_ID])
    if (existing === null) throw new Error('시험 개정본이 없다.')
    const id = '00000000-0000-4000-8000-000000000604'
    await repository.insert({
      ...existing,
      id,
      number: 2,
      parentRevisionId: REVISION_ID,
      inputHash: 'd'.repeat(64),
      requestId: 'request-new',
    })
    expect(await repository.countCreatedBySince(USER_ID, new Date(Date.now() - 86_400_000))).toBe(2)
    expect(await repository.findInOrganizations(id, [ORG_ID])).toMatchObject({ number: 2 })
  })
})
