import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, PROJECT_ID, seedProjectFoundation } from '../../support/platform-project-db'

describe('프로젝트 트랜잭션 작업 단위', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
  })
  afterEach(async () => database.close())

  it('프로젝트와 사용량 행을 잠근 뒤 실패하면 사용량 증가도 되돌린다', async () => {
    const work = new DrizzleUnitOfWork(database.db)
    await expect(
      work.run(async (tx) => {
        expect(await tx.projects.lockForUpdate(ORG_ID, PROJECT_ID)).toMatchObject({
          id: PROJECT_ID,
        })
        expect(await tx.usage.lockForUpdate(ORG_ID)).toMatchObject({ revisionCount: 0 })
        await tx.usage.add(ORG_ID, 1, 2048)
        throw new Error('시험 실패')
      }),
    ).rejects.toThrow('시험 실패')
    const rows = await database.client.query(
      'select revision_count, stored_bytes from organization_usage where organization_id = $1',
      [ORG_ID],
    )
    expect(rows.rows[0]).toEqual({ revision_count: 0, stored_bytes: 0 })
  })
})
