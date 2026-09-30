import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import {
  ORG_ID,
  PROJECT_ID,
  REVISION_ID,
  RUN_ID,
  SCENARIO_ID,
  SECOND_ORG_ID,
  USER_ID,
  insertRevision,
  insertRun,
  seedProjectFoundation,
} from '../../support/platform-project-db'

const COMPARISON_ID = '00000000-0000-4000-8000-000000000901'
const TARGET_RUN_ID = '00000000-0000-4000-8000-000000000702'
const runId = (index: number) => `00000000-0000-4000-8000-${String(710 + index).padStart(12, '0')}`
const keyOf = (index: number) => `run-${index.toString(16).padStart(16, '0')}`

async function insertComparison(
  database: TestDatabase,
  overrides: { readonly baselineRunId?: string; readonly projectId?: string } = {},
) {
  await database.client.query(
    `insert into comparisons
      (id, organization_id, project_id, kind, title, baseline_run_id, run_ids,
       reference_fingerprints, result, result_hash, created_by, request_id)
     values ($1,$2,$3,'price_refresh',null,$4,$5::jsonb,'[]'::jsonb,'{}'::jsonb,repeat('e',64),$6,'request-comparison')`,
    [
      COMPARISON_ID,
      ORG_ID,
      overrides.projectId ?? PROJECT_ID,
      overrides.baselineRunId ?? RUN_ID,
      JSON.stringify([RUN_ID, TARGET_RUN_ID]),
      USER_ID,
    ],
  )
}

async function insertLink(
  database: TestDatabase,
  run: string,
  position: number,
  isBaseline: boolean,
  overrides: { readonly scenarioId?: string; readonly revisionId?: string } = {},
) {
  await database.client.query(
    `insert into comparison_runs
      (comparison_id, organization_id, project_id, scenario_id, revision_id, run_id, position, is_baseline)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      COMPARISON_ID,
      ORG_ID,
      PROJECT_ID,
      overrides.scenarioId ?? SCENARIO_ID,
      overrides.revisionId ?? REVISION_ID,
      run,
      position,
      isBaseline,
    ],
  )
}

/** 트랜잭션 안에서 작업을 실행하고 커밋한다. 커밋 때 확인하는 제약의 오류를 그대로 전달한다. */
async function inTransaction(database: TestDatabase, work: () => Promise<void>) {
  await database.client.query('begin')
  try {
    await work()
    await database.client.query('commit')
  } catch (error) {
    await database.client.query('rollback')
    throw error
  }
}

describe('저장 비교 스키마(마이그레이션 0011, 3-5)', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
    await insertRevision(database)
    await insertRun(database, RUN_ID, 'completed')
    await insertRun(database, TARGET_RUN_ID, 'completed', ORG_ID, keyOf(2))
  })
  afterEach(async () => database.close())

  it('기준 실행 1개와 비교 실행 1개를 같은 트랜잭션에서 저장한다', async () => {
    // Act
    await inTransaction(database, async () => {
      await insertComparison(database)
      await insertLink(database, RUN_ID, 0, true)
      await insertLink(database, TARGET_RUN_ID, 1, false)
    })

    // Assert
    const rows = await database.client.query('select count(*)::int as count from comparison_runs')
    expect(rows.rows[0]).toEqual({ count: 2 })
  })

  it('연결한 실행이 2개 미만이면 커밋 때 거부한다', async () => {
    // Act and Assert
    await expect(
      inTransaction(database, async () => {
        await insertComparison(database)
        await insertLink(database, RUN_ID, 0, true)
      }),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('기준 실행이 2개이면 거부하고, 기준 실행이 비교의 baseline_run_id와 다르면 커밋 때 거부한다', async () => {
    // Act and Assert
    await expect(
      inTransaction(database, async () => {
        await insertComparison(database)
        await insertLink(database, RUN_ID, 0, true)
        await insertLink(database, TARGET_RUN_ID, 1, true)
      }),
    ).rejects.toMatchObject({ code: '23505' })
    await expect(
      inTransaction(database, async () => {
        await insertComparison(database, { baselineRunId: TARGET_RUN_ID })
        await insertLink(database, RUN_ID, 0, true)
        await insertLink(database, TARGET_RUN_ID, 1, false)
      }),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('실행이 10개를 넘으면 거부한다', async () => {
    // Arrange
    for (let index = 0; index < 10; index++)
      await insertRun(database, runId(index), 'completed', ORG_ID, keyOf(index + 10))

    // Act and Assert
    await expect(
      inTransaction(database, async () => {
        await insertComparison(database)
        await insertLink(database, RUN_ID, 0, true)
        for (let index = 0; index < 10; index++)
          await insertLink(database, runId(index), index + 1, false)
      }),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('다른 프로젝트의 시나리오나 다른 개정본의 실행은 연결하지 못한다', async () => {
    // Arrange
    const otherProject = '00000000-0000-4000-8000-000000000402'
    const otherScenario = '00000000-0000-4000-8000-000000000502'
    await database.client.query(
      "insert into projects(id, organization_id, name, default_currency, created_by) values($1,$2,'다른 프로젝트','USD',$3)",
      [otherProject, ORG_ID, USER_ID],
    )
    await database.client.query(
      "insert into scenarios(id,organization_id,project_id,name,created_by) values($1,$2,$3,'다른 시나리오',$4)",
      [otherScenario, ORG_ID, otherProject, USER_ID],
    )

    // Act and Assert
    await expect(
      inTransaction(database, async () => {
        await insertComparison(database)
        await insertLink(database, RUN_ID, 0, true, { scenarioId: otherScenario })
      }),
    ).rejects.toMatchObject({ code: '23503' })
  })

  it('다른 조직의 프로젝트에는 비교를 저장하지 못한다', async () => {
    // Arrange
    const otherProject = '00000000-0000-4000-8000-000000000403'
    await database.client.query(
      "insert into projects(id, organization_id, name, default_currency, created_by) values($1,$2,'다른 조직','USD',$3)",
      [otherProject, SECOND_ORG_ID, USER_ID],
    )

    // Act and Assert
    await expect(insertComparison(database, { projectId: otherProject })).rejects.toMatchObject({
      code: '23503',
    })
  })

  it.each([
    "update comparisons set title = '바꾼 제목'",
    'update comparisons set result = \'{"changed":true}\'',
    'delete from comparisons',
    'update comparison_runs set position = 5',
    'delete from comparison_runs',
  ])('%s는 저장한 비교를 변경하지 못한다', async (statement) => {
    // Arrange
    await inTransaction(database, async () => {
      await insertComparison(database)
      await insertLink(database, RUN_ID, 0, true)
      await insertLink(database, TARGET_RUN_ID, 1, false)
    })

    // Act and Assert
    await expect(database.client.query(statement)).rejects.toMatchObject({ code: '55000' })
  })

  it('비교에 연결한 실행은 삭제하지 못한다', async () => {
    // Arrange
    await inTransaction(database, async () => {
      await insertComparison(database)
      await insertLink(database, RUN_ID, 0, true)
      await insertLink(database, TARGET_RUN_ID, 1, false)
    })

    // Act and Assert
    await expect(
      database.client.query('delete from calculation_runs where id = $1', [TARGET_RUN_ID]),
    ).rejects.toBeDefined()
  })
})
