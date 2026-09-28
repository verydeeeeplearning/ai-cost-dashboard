import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID } from '../../support/platform-db'

describe('주간 운영 점검 SQL', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f.database.close())
  it('모든 조직의 최근 7일 실패와 개정·결과 바이트를 비교하고, 사용량 불일치를 확인한다', async () => {
    const project = await f.project(),
      saved = await f.scenario(project.id)
    for (const recent of [true, false])
      await f.database.client.query(
        `insert into calculation_runs (id,organization_id,revision_id,status,manifest,engine_version,engine_artifact_hash,catalog_release_id,failure_code,duration_ms,requested_by,created_at,request_id)
         select $1,organization_id,revision_id,'failed',manifest,engine_version,engine_artifact_hash,catalog_release_id,'SERVER_CALCULATION_FAILED',0,requested_by,now()-($2::int*interval '1 day'),'weekly-check'
         from calculation_runs where id=$3`,
        [randomUUID(), recent ? 1 : 8, saved.run.id],
      )
    const query = readFileSync('scripts/operations/platform-weekly-check.sql', 'utf8')
    const first = (await f.database.client.query<{ organization_id: string }>(query)).rows
    expect(first).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          organization_id: ORG_ID,
          failed_runs_7_days: 1,
          usage_matches: true,
          actual_revision_count: 1,
        }),
        expect.objectContaining({
          organization_id: SECOND_ORG_ID,
          failed_runs_7_days: 0,
          usage_matches: true,
          actual_revision_count: 0,
        }),
      ]),
    )
    await f.database.client.query(
      'update organization_usage set revision_count=revision_count+1,stored_bytes=stored_bytes+2 where organization_id=$1',
      [ORG_ID],
    )
    const drift = (await f.database.client.query<{ organization_id: string }>(query)).rows.find(
      (row) => row.organization_id === ORG_ID,
    )
    expect(drift).toMatchObject({
      usage_matches: false,
      revision_difference: 1,
      bytes_difference: 2,
    })
  })
})
