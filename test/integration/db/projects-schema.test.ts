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

describe('프로젝트와 개정본 스키마(마이그레이션 0004)', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
  })

  afterEach(async () => {
    await database.close()
  })

  it('시나리오, 개정본과 실행은 다른 조직의 부모를 참조하지 못한다', async () => {
    await expect(
      database.client.query(
        `insert into scenarios
          (id, organization_id, project_id, name, status, latest_revision_number, created_by)
         values ('00000000-0000-4000-8000-000000000502', $1, $2, '다른 조직', 'active', 0, $3)`,
        [SECOND_ORG_ID, PROJECT_ID, USER_ID],
      ),
    ).rejects.toMatchObject({ code: '23503' })
    await expect(
      database.client.query(
        `insert into scenario_revisions
          (id, organization_id, scenario_id, number, input, input_schema_version, input_hash,
           input_size_bytes, reference_release_id, note, assumptions, source, created_by, request_id)
         values ('00000000-0000-4000-8000-000000000602', $1, $2, 1, '{}'::jsonb, 3,
                 repeat('b', 64), 2, 'release-one', '', '{}'::jsonb, 'editor', $3, 'request-two')`,
        [SECOND_ORG_ID, SCENARIO_ID, USER_ID],
      ),
    ).rejects.toMatchObject({ code: '23503' })
    await insertRevision(database)
    await expect(insertRun(database, RUN_ID, 'failed', SECOND_ORG_ID)).rejects.toMatchObject({
      code: '23503',
    })
  })

  it('최신 개정 외래키는 트랜잭션 끝에서 확인한다', async () => {
    const newScenario = '00000000-0000-4000-8000-000000000503'
    const newRevision = '00000000-0000-4000-8000-000000000603'
    await database.client.query('begin')
    try {
      await database.client.query(
        `insert into scenarios
          (id, organization_id, project_id, name, status, latest_revision_id,
           latest_revision_number, created_by)
         values ($1, $2, $3, '새 시나리오', 'active', $4, 1, $5)`,
        [newScenario, ORG_ID, PROJECT_ID, newRevision, USER_ID],
      )
      await database.client.query(
        `insert into scenario_revisions
          (id, organization_id, scenario_id, number, input, input_schema_version, input_hash,
           input_size_bytes, reference_release_id, note, assumptions, source, created_by, request_id)
         values ($1, $2, $3, 1, '{}'::jsonb, 3, repeat('b', 64), 2, 'release-one', '',
                 '{}'::jsonb, 'editor', $4, 'request-three')`,
        [newRevision, ORG_ID, newScenario, USER_ID],
      )
      await database.client.query('commit')
    } catch (error) {
      await database.client.query('rollback')
      throw error
    }
  })

  it('개정본의 수정과 삭제를 P0001로 거부한다', async () => {
    await insertRevision(database)
    await expect(
      database.client.query('update scenario_revisions set note = $1 where id = $2', [
        '변경',
        REVISION_ID,
      ]),
    ).rejects.toMatchObject({ code: 'P0001' })
    await expect(
      database.client.query('delete from scenario_revisions where id = $1', [REVISION_ID]),
    ).rejects.toMatchObject({ code: 'P0001' })
  })

  it('실행의 상태별 제약과 상태 전이를 적용한다', async () => {
    await insertRevision(database)
    await expect(
      database.client.query(
        `insert into calculation_runs
          (id, organization_id, revision_id, calculation_key, calculation_kind, status,
           manifest, engine_version, engine_artifact_hash, catalog_release_id, input_hash,
           duration_ms, requested_by, request_id)
         values ($1, $2, $3, 'run-aaaaaaaaaaaaaaaa', 'report', 'completed', '{}'::jsonb,
                 '1.1.0', 'development', 'release-one', repeat('c', 64), 0, $4, 'request')`,
        [RUN_ID, ORG_ID, REVISION_ID, USER_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
    await insertRun(database, RUN_ID, 'queued')
    await database.client.query("update calculation_runs set status = 'running' where id = $1", [
      RUN_ID,
    ])
    await expect(
      database.client.query("update calculation_runs set engine_version = '2.0.0' where id = $1", [
        RUN_ID,
      ]),
    ).rejects.toMatchObject({ code: 'P0001' })
    await expect(
      database.client.query("update calculation_runs set status = 'queued' where id = $1", [
        RUN_ID,
      ]),
    ).rejects.toMatchObject({ code: 'P0001' })
    await expect(
      database.client.query('delete from calculation_runs where id = $1', [RUN_ID]),
    ).rejects.toMatchObject({ code: 'P0001' })
  })

  it('입력 준비 실패 실행은 계산 키와 입력 해시가 없어도 보관한다', async () => {
    await insertRevision(database)
    await database.client.query(
      `insert into calculation_runs
        (id, organization_id, revision_id, calculation_kind, status, manifest,
         engine_version, engine_artifact_hash, catalog_release_id, failure_code,
         duration_ms, requested_by, request_id)
       values ($1, $2, $3, 'report', 'failed', '{}'::jsonb,
               '1.1.0', 'development', 'release-one', 'PREPARE_ERROR', 0, $4, 'request-prepare')`,
      [RUN_ID, ORG_ID, REVISION_ID, USER_ID],
    )
    const result = await database.client.query(
      'select calculation_key, input_hash from calculation_runs where id = $1',
      [RUN_ID],
    )
    expect(result.rows[0]).toEqual({ calculation_key: null, input_hash: null })
  })

  it('활성 시나리오 이름만 고유하고 보관한 이름은 다시 쓸 수 있다', async () => {
    const insert = (id: string) =>
      database.client.query(
        `insert into scenarios
          (id, organization_id, project_id, name, status, latest_revision_number, created_by)
         values ($1, $2, $3, '기준안', 'active', 0, $4)`,
        [id, ORG_ID, PROJECT_ID, USER_ID],
      )
    await expect(insert('00000000-0000-4000-8000-000000000504')).rejects.toMatchObject({
      code: '23505',
    })
    await database.client.query(
      `update scenarios set status = 'archived', archived_by = $1, archived_at = now()
       where id = $2`,
      [USER_ID, SCENARIO_ID],
    )
    await insert('00000000-0000-4000-8000-000000000504')
  })

  it('같은 계산 키의 완료 실행은 1개이며 실패 실행은 여러 개를 허용한다', async () => {
    await insertRevision(database)
    await insertRun(database, RUN_ID, 'failed')
    await insertRun(database, '00000000-0000-4000-8000-000000000702', 'failed')
    await insertRun(database, '00000000-0000-4000-8000-000000000703', 'completed')
    await expect(
      insertRun(database, '00000000-0000-4000-8000-000000000704', 'completed'),
    ).rejects.toMatchObject({ code: '23505' })
  })
})
