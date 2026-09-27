import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleOrganizationUsageRepository } from '@/infrastructure/db/repositories/organization-usage-repository'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, seedPlatformIdentity } from '../../../support/platform-db'

describe('조직 사용량 행 잠금', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })
  afterEach(async () => database.close())

  it('같은 트랜잭션의 잠금 조회 뒤 개정본 수와 저장 용량을 증가시킨다', async () => {
    await expect(
      new DrizzleOrganizationUsageRepository(database.db).lockForUpdate(ORG_ID),
    ).rejects.toThrow()
    await database.client.query('begin')
    try {
      const repository = new DrizzleOrganizationUsageRepository(database.db, true)
      expect(await repository.lockForUpdate(SECOND_ORG_ID)).toMatchObject({ revisionCount: 0 })
      await repository.add(ORG_ID, 2, 2048)
      expect(await repository.lockForUpdate(ORG_ID)).toMatchObject({
        revisionCount: 2,
        storedBytes: 2048,
      })
      await database.client.query('commit')
    } catch (error) {
      await database.client.query('rollback')
      throw error
    }
  })
})
