import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleRunRepository } from '@/infrastructure/db/repositories/run-repository'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import {
  ORG_ID,
  REVISION_ID,
  RUN_ID,
  SECOND_ORG_ID,
  USER_ID,
  insertRevision,
  insertRun,
  seedProjectFoundation,
} from '../../../support/platform-project-db'

describe('계산 실행 저장소', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
    await insertRevision(database)
    await insertRun(database, RUN_ID, 'failed')
  })
  afterEach(async () => database.close())

  it('조직 범위 조회와 같은 계산 키의 완료 실행 재사용을 확인한다', async () => {
    const repository = new DrizzleRunRepository(database.db)
    expect(await repository.findInOrganizations(RUN_ID, [])).toBeNull()
    expect(await repository.findInOrganizations(RUN_ID, [SECOND_ORG_ID])).toBeNull()
    expect(await repository.findInOrganizations(RUN_ID, [ORG_ID])).toMatchObject({
      status: 'failed',
    })
    expect(
      await repository.findCompletedByKey(ORG_ID, REVISION_ID, 'run-aaaaaaaaaaaaaaaa'),
    ).toBeNull()
    const completedId = '00000000-0000-4000-8000-000000000702'
    await insertRun(database, completedId, 'completed')
    expect(
      await repository.findCompletedByKey(ORG_ID, REVISION_ID, 'run-aaaaaaaaaaaaaaaa'),
    ).toMatchObject({ id: completedId })
  })

  it('입력 준비 실패 실행을 추가하고 조직 범위에서만 조회한다', async () => {
    const repository = new DrizzleRunRepository(database.db)
    const id = '00000000-0000-4000-8000-000000000705'
    await repository.insert({
      id,
      organizationId: ORG_ID,
      revisionId: REVISION_ID,
      calculationKey: null,
      status: 'failed',
      completeness: null,
      manifest: {},
      engineVersion: '1.1.0',
      engineArtifactHash: 'development',
      catalogReleaseId: 'release-one',
      inputHash: null,
      resultDocument: null,
      resultSchemaVersion: null,
      resultHash: null,
      resultSummary: null,
      comparisonBasis: null,
      resultSizeBytes: null,
      failureCode: 'PREPARE_ERROR',
      durationMs: 0,
      requestedBy: USER_ID,
      createdAt: new Date(),
      requestId: 'request-prepare',
    })
    expect(await repository.findInOrganizations(id, [ORG_ID])).toMatchObject({
      calculationKey: null,
      status: 'failed',
    })
    expect(await repository.findInOrganizations(id, [SECOND_ORG_ID])).toBeNull()
  })
})
