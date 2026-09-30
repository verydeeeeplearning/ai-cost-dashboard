import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import {
  BASELINE_ID,
  NEXT_BASELINE_ID,
  insertBaseline,
  seedBudgetFoundation,
} from '../../support/platform-budget-db'
import { ORG_ID, PROJECT_ID, SCENARIO_ID, USER_ID } from '../../support/platform-project-db'

describe('승인 예산 스키마(마이그레이션 0005)', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedBudgetFoundation(database)
  })
  afterEach(async () => database.close())
  it('다른 프로젝트의 시나리오, 다른 시나리오의 개정, 다른 개정의 실행을 참조하지 못한다', async () => {
    const project = '00000000-0000-4000-8000-000000000402',
      scenario = '00000000-0000-4000-8000-000000000502',
      revision = '00000000-0000-4000-8000-000000000602'
    await database.client.query(
      "insert into projects(id, organization_id, name, default_currency, created_by) values($1,$2,'다른 프로젝트','USD',$3)",
      [project, ORG_ID, USER_ID],
    )
    await expect(insertBaseline(database, { projectId: project })).rejects.toMatchObject({
      code: '23503',
    })
    await database.client.query(
      "insert into scenarios(id,organization_id,project_id,name,created_by) values($1,$2,$3,'다른 시나리오',$4)",
      [scenario, ORG_ID, PROJECT_ID, USER_ID],
    )
    await expect(insertBaseline(database, { scenarioId: scenario })).rejects.toMatchObject({
      code: '23503',
    })
    await database.client.query(
      `insert into scenario_revisions
      (id, organization_id, scenario_id, number, input, input_schema_version, input_hash, input_size_bytes, reference_release_id, assumptions, source, created_by, request_id)
      values($1,$2,$3,2,'{}',3,repeat('a',64),2,'release-one','{}','editor',$4,'another-revision')`,
      [revision, ORG_ID, SCENARIO_ID, USER_ID],
    )
    await expect(insertBaseline(database, { revisionId: revision })).rejects.toMatchObject({
      code: '23503',
    })
  })
  it('프로젝트마다 승인 상태의 예산은 1개다', async () => {
    await insertBaseline(database)
    await expect(insertBaseline(database, { id: NEXT_BASELINE_ID })).rejects.toMatchObject({
      code: '23505',
    })
  })
  it.each([
    'delete from budget_baselines',
    'truncate budget_baselines',
    "update budget_baselines set snapshot = '{}'",
    "update budget_baselines set approval_reason = '바꾼 사유'",
  ])('%s는 불변 기록을 변경하지 못한다', async (sql) => {
    await insertBaseline(database)
    // 0016부터 기간 대응(actual_period_mappings)이 승인 예산을 참조하므로, truncate는 트리거보다 먼저 외래키 참조
    // 검사(0A000)에서 거부될 수 있다. 어느 쪽이든 불변 기록은 바뀌지 않는다.
    const error = await database.client.query(sql).then(
      () => null,
      (cause: { code?: string }) => cause,
    )
    expect(['55000', '0A000']).toContain(error?.code)
  })
  it('철회한 예산을 승인 상태로 되돌릴 수 없다', async () => {
    await insertBaseline(database)
    await database.client.query(
      "update budget_baselines set status='withdrawn',withdrawn_by=$1,withdrawn_at=now(),withdrawal_reason='철회' where id=$2",
      [USER_ID, BASELINE_ID],
    )
    await expect(
      database.client.query(
        "update budget_baselines set status='approved',withdrawn_by=null,withdrawn_at=null,withdrawal_reason=null where id=$1",
        [BASELINE_ID],
      ),
    ).rejects.toMatchObject({ code: '55000' })
  })
  it.each([
    { supersededAt: new Date() },
    { withdrawnBy: USER_ID },
    { status: 'withdrawn' as const },
    { approvalReason: '' },
    { withdrawalReason: '사유만 있음' },
  ])('대체·철회·사유의 필수 열 조합을 확인한다: %j', async (fields) => {
    await expect(insertBaseline(database, fields)).rejects.toMatchObject({ code: '23514' })
  })
  it('이전 승인 UPDATE 뒤 새 승인 INSERT가 성공하고, 대체 참조는 커밋 때 확인한다', async () => {
    await insertBaseline(database)
    await database.client.query('begin')
    try {
      await database.client.query(
        "update budget_baselines set status='superseded',superseded_by=$1,superseded_at=now() where id=$2",
        [NEXT_BASELINE_ID, BASELINE_ID],
      )
      await insertBaseline(database, { id: NEXT_BASELINE_ID, previousBaselineId: BASELINE_ID })
      await database.client.query('commit')
    } catch (cause) {
      await database.client.query('rollback')
      throw cause
    }
    expect(
      (await database.client.query("select id from budget_baselines where status='approved'")).rows,
    ).toEqual([{ id: NEXT_BASELINE_ID }])
  })
  it('대체 대상의 새 행을 추가하지 않고 커밋하면, 23503으로 실패한다', async () => {
    await insertBaseline(database)
    await database.client.query('begin')
    await database.client.query(
      "update budget_baselines set status='superseded',superseded_by=$1,superseded_at=now() where id=$2",
      [NEXT_BASELINE_ID, BASELINE_ID],
    )
    await expect(database.client.query('commit')).rejects.toMatchObject({ code: '23503' })
    await database.client.query('rollback')
    expect((await database.client.query('select status from budget_baselines')).rows).toEqual([
      { status: 'approved' },
    ])
  })
})
