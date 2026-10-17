import { expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { DrizzleDecisionFactRepository } from '@/infrastructure/db/repositories/decision-fact-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { makeDecisionFact, factScope } from '../../../support/decision-facts'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'

const identity = (key: string, revision: string) =>
  createHash('sha256')
    .update(canonicalJson([key, revision]))
    .digest('hex')
function row(fact: DecisionFact, id: string): Record<string, unknown> {
  return {
    id,
    organization_id: fact.organizationId,
    data_mode: fact.dataMode,
    source_id: fact.sourceId,
    source_record_key: fact.sourceRecordKey,
    source_revision: fact.sourceRevision,
    identity_hash: identity(fact.sourceRecordKey, fact.sourceRevision),
    parent_identity_hash: fact.supersedes
      ? identity(fact.supersedes.sourceRecordKey, fact.supersedes.sourceRevision)
      : null,
    kind: fact.kind,
    service_key: fact.serviceKey,
    payload_hash: fact.payloadHash,
    payload: fact,
    period_start: new Date(fact.effectivePeriod.start),
    period_end: new Date(fact.effectivePeriod.end),
    event_time: new Date(fact.eventTime),
    observed_at: new Date(fact.observedAt),
    ingested_at: new Date(fact.observedAt),
    parent_present: true,
  }
}
function setup() {
  const a = makeDecisionFact({ sourceRecordKey: 'a' }),
    b = makeDecisionFact({
      sourceRecordKey: 'b',
      sourceRevision: '2',
      supersedes: { sourceRecordKey: 'b', sourceRevision: '1' },
      operation: 'correct',
    })
  const rows = [row(b, 'b-id'), row(a, 'a-id')]
  const execute = vi.fn(async (_statement: SQL) => ({ rows }))
  const repository = new DrizzleDecisionFactRepository({ execute } as unknown as PlatformDatabase)
  return { a, b, rows, execute, repository }
}
it('다른 반환 순서와 중복 요청 identity도 요청 순서대로 고정 자료와 parent 상태를 반환합니다', async () => {
  const f = setup()
  const values = await f.repository.getFacts(factScope, f.a.sourceId, [
    f.a,
    f.b,
    f.a,
    { sourceRecordKey: 'missing', sourceRevision: '1' },
  ])
  expect(values.map((v) => v?.id ?? null)).toEqual(['a-id', 'b-id', 'a-id', null])
  expect(values[1]?.parentPresent).toBe(true)
  expect(values[0]?.parentPresent).toBeNull()
  expect(f.execute).toHaveBeenCalledTimes(1)
  const query = new PgDialect().sqlToQuery(f.execute.mock.calls[0]![0])
  expect(query.sql).toContain('organization_id')
  expect(query.params).toContain(factScope.organizationId)
  expect(query.params).toContain(factScope.dataMode)
  expect(query.params).toContain(f.a.sourceId)
})
it.each(['duplicate', 'scope', 'source', 'organization', 'payload'] as const)(
  'batch 반환의 %s 위반을 거부합니다',
  async (reason) => {
    const f = setup()
    if (reason === 'duplicate') f.rows.push(f.rows[0]!)
    if (reason === 'scope')
      f.rows[0] = row(makeDecisionFact({ ...f.b, dataMode: 'customer' }), 'b-id')
    if (reason === 'source')
      f.rows[0] = row(makeDecisionFact({ ...f.b, sourceId: 'another-source' }), 'b-id')
    if (reason === 'organization')
      f.rows[0] = row(
        makeDecisionFact({ ...f.b, organizationId: '00000000-0000-4000-8000-000000000099' }),
        'b-id',
      )
    if (reason === 'payload') f.rows[0]!.payload = { ...f.b, payloadHash: 'f'.repeat(64) }
    const result = f.repository.getFacts(factScope, f.a.sourceId, [f.a, f.b])
    if (reason === 'payload') await expect(result).rejects.toThrow('DECISION_FACT_HASH_MISMATCH')
    else await expect(result).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  },
)

it('빈 목록은 읽지 않고 501개의 서로 다른 identity는 500개씩 범위를 나눠 조회합니다', async () => {
  const facts = Array.from({ length: 501 }, (_, i) =>
    makeDecisionFact({ sourceRecordKey: `key-${i}` }),
  )
  const rows = facts.map((fact, i) => row(fact, `id-${i}`))
  const execute = vi.fn(async (statement: SQL) => {
    const params = new PgDialect().sqlToQuery(statement).params
    return { rows: rows.filter((row) => params.includes(row.identity_hash)) }
  })
  const repo = new DrizzleDecisionFactRepository({ execute } as unknown as PlatformDatabase)
  expect(await repo.getFacts(factScope, facts[0]!.sourceId, [])).toEqual([])
  expect(execute).not.toHaveBeenCalled()
  const values = await repo.getFacts(factScope, facts[0]!.sourceId, facts)
  expect(values).toHaveLength(501)
  expect(values[500]?.id).toBe('id-500')
  expect(execute).toHaveBeenCalledTimes(2)
})

it('같은 조직 UUID의 대소문자 표기는 기존 scope 계약대로 같은 조직으로 읽습니다', async () => {
  const scope = { ...factScope, organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
  const fact = makeDecisionFact(scope)
  const execute = vi.fn(async () => ({ rows: [row(fact, 'case-id')] }))
  const repository = new DrizzleDecisionFactRepository({ execute } as unknown as PlatformDatabase)
  const result = await repository.getFacts(
    { ...scope, organizationId: scope.organizationId.toUpperCase() },
    fact.sourceId,
    [fact],
  )
  expect(result[0]?.id).toBe('case-id')
})
