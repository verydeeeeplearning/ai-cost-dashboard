import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, seedPlatformIdentity } from '../../../support/platform-db'
import { uid } from '../../../unit/domain/enterprise/decision-fixtures'
import { createInvestmentFixture } from '../../../support/enterprise-investments'

describe('고정 평가 목록 저장소의 읽기 경계', () => {
  let database: TestDatabase
  let queries: string[]
  beforeEach(async () => {
    queries = []
    database = await createTestDatabase((query) =>
      queries.push(query.replace(/\s+/g, ' ').trim().toLowerCase()),
    )
    await seedPlatformIdentity(database)
    queries = []
  })
  afterEach(async () => database.close())

  it.each(['demo', 'customer'] as const)(
    '%s 합성 목록의 빈 결과를 read-only snapshot에서 반환합니다',
    async (dataMode) => {
      const result = await new DrizzleEnterpriseUnitOfWork(database.db).readSnapshot(async (tx) => {
        expect('insert' in tx.evaluations).toBe(false)
        expect('audit' in tx).toBe(false)
        return tx.evaluations.listDecisionEvaluationOptions(
          { organizationId: ORG_ID, dataMode },
          uid(3),
          { limit: 20 },
        )
      })
      expect(result).toEqual({ items: [], nextCursor: null })
      expect(queries.some((q) => q.includes('repeatable read read only'))).toBe(true)
      expect(queries.filter((q) => /^(insert|update|delete)\b/.test(q))).toEqual([])
    },
  )

  it.each([0, 51, 1.5])('잘못된 한도 %s로 넓은 조회를 실행하지 않습니다', async (limit) => {
    await expect(
      new DrizzleEnterpriseUnitOfWork(database.db).readSnapshot((tx) =>
        tx.evaluations.listDecisionEvaluationOptions(
          { organizationId: ORG_ID, dataMode: 'demo' },
          uid(3),
          { limit },
        ),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(queries.filter((q) => q.includes('from enterprise_decision_evaluations'))).toEqual([])
  })
})

describe('동률 평가 25개의 실제 SQL keyset 페이지', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>
  let caseId: string
  beforeEach(async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    const owner = await f.database.client.query<{ case_id: string }>(
      'select case_id from enterprise_decision_case_revisions where id=$1',
      [f.choice.caseRevisionId],
    )
    caseId = owner.rows[0]!.case_id
    for (let i = 1; i <= 24; i++)
      await f.database.client.query(
        `
      insert into enterprise_decision_evaluations
        (id,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,format,version,engine_version,fingerprint,input_manifest_hash,result_hash,payload,created_at,created_by)
      select $1,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,format,version,engine_version,fingerprint,input_manifest_hash,result_hash,payload,created_at,created_by
      from enterprise_decision_evaluations where id=$2`,
        [uid(200 + i), f.choice.evaluationRunId],
      )
  })
  afterEach(async () => f.database.close())

  it('동일 생성 시각도 ID 내림차순으로 20개와 5개를 중복·누락 없이 읽습니다', async () => {
    const first = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.listDecisionEvaluationOptions(f.scope, caseId, { limit: 20 }),
    )
    expect(first.items).toHaveLength(20)
    expect(first.nextCursor).not.toBeNull()
    const second = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.listDecisionEvaluationOptions(f.scope, caseId, {
        limit: 20,
        cursor: first.nextCursor!,
      }),
    )
    expect(second.items).toHaveLength(5)
    expect(second.nextCursor).toBeNull()
    const actual = [...first.items, ...second.items].map((v) => v.id)
    const expected = (
      await f.database.client.query<{ id: string }>(
        'select id from enterprise_decision_evaluations where case_revision_id=$1 order by created_at desc,id desc',
        [f.choice.caseRevisionId],
      )
    ).rows.map((v) => v.id)
    expect(actual).toEqual(expected)
    expect(new Set(actual).size).toBe(25)
    const repeat = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.listDecisionEvaluationOptions(f.scope, caseId, { limit: 20 }),
    )
    expect(repeat).toEqual(first)
  })

  it.each(['organizationId', 'dataMode', 'caseId', 'caseRevisionId', 'sort', 'version'] as const)(
    'cursor의 %s 문맥을 바꾸면 거절합니다',
    async (key) => {
      const first = await f.dependencies.unitOfWork.readSnapshot((tx) =>
        tx.evaluations.listDecisionEvaluationOptions(f.scope, caseId, { limit: 20 }),
      )
      const cursor = JSON.parse(
        Buffer.from(first.nextCursor!, 'base64url').toString('utf8'),
      ) as Record<string, unknown>
      cursor[key] =
        key === 'version'
          ? 2
          : key === 'dataMode'
            ? 'customer'
            : key === 'sort'
              ? 'id_asc'
              : uid(900)
      await expect(
        f.dependencies.unitOfWork.readSnapshot((tx) =>
          tx.evaluations.listDecisionEvaluationOptions(f.scope, caseId, {
            cursor: Buffer.from(JSON.stringify(cursor)).toString('base64url'),
          }),
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    },
  )

  it('DB 생성 시각의 마이크로초를 cursor에 보존하여 다음 페이지를 빠뜨리지 않습니다', async () => {
    for (let i = 1; i <= 3; i++)
      await f.database.client.query(
        `
      insert into enterprise_decision_evaluations
        (id,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,format,version,engine_version,fingerprint,input_manifest_hash,result_hash,payload,created_at,created_by)
      select $1,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,format,version,engine_version,fingerprint,input_manifest_hash,result_hash,payload,$3::timestamptz,created_by
      from enterprise_decision_evaluations where id=$2`,
        [uid(800 + i), f.choice.evaluationRunId, `2026-10-07T00:00:00.00012${i}Z`],
      )
    const first = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.listDecisionEvaluationOptions(f.scope, caseId, { limit: 1 }),
    )
    const second = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.listDecisionEvaluationOptions(f.scope, caseId, {
        limit: 50,
        cursor: first.nextCursor!,
      }),
    )
    const expected = (
      await f.database.client.query<{ id: string }>(
        'select id from enterprise_decision_evaluations where case_revision_id=$1 order by created_at desc,id desc',
        [f.choice.caseRevisionId],
      )
    ).rows.map((v) => v.id)
    expect([...first.items, ...second.items].map((v) => v.id)).toEqual(expected)
    expect(second.nextCursor).toBeNull()
  })
})
