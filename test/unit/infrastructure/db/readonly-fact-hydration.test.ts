import { afterEach, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { DrizzleDecisionFactRepository } from '@/infrastructure/db/repositories/decision-fact-repository'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { decisionFactSchema } from '@/infrastructure/persistence/decision-fact-schema'
import { makeDecisionFact, factScope } from '../../../support/decision-facts'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
afterEach(() => vi.restoreAllMocks())
function setup() {
  const fact = makeDecisionFact()
  const identity = (key: string, revision: string) =>
    createHash('sha256')
      .update(canonicalJson([key, revision]))
      .digest('hex')
  const row = {
    id: '00000000-0000-4000-8000-000000000801',
    organization_id: fact.organizationId,
    data_mode: fact.dataMode,
    source_id: fact.sourceId,
    source_record_key: fact.sourceRecordKey,
    source_revision: fact.sourceRevision,
    identity_hash: identity(fact.sourceRecordKey, fact.sourceRevision),
    parent_identity_hash: null,
    kind: fact.kind,
    service_key: fact.serviceKey,
    payload_hash: fact.payloadHash,
    payload: fact,
    period_start: new Date(fact.effectivePeriod.start),
    period_end: new Date(fact.effectivePeriod.end),
    event_time: new Date(fact.eventTime),
    observed_at: new Date(fact.observedAt),
    ingested_at: new Date(fact.observedAt),
    parent_present: false,
  }
  const execute = vi.fn(async () => ({ rows: [row] }))
  const db = { execute } as unknown as PlatformDatabase
  const snapshot = createReadonlyQuerySnapshot(db)
  const repo = new DrizzleDecisionFactRepository(snapshot.database)
  const decode = vi.spyOn(decisionFactSchema, 'parse')
  return { fact, row, db, snapshot, repo, decode }
}
it('동일 RO snapshot의 정확한 fact 본문 decode만 공유하고 반환 본문 변조는 분리합니다', async () => {
  const f = setup()
  const first = await f.repo.getFact(factScope, f.fact.sourceId, f.fact)
  ;(first!.fact.missingFields as string[]).push('caller-only')
  const next = await f.repo.getFact(factScope, f.fact.sourceId, f.fact)
  expect(next!.fact.missingFields).toEqual([])
  expect(next!.fact.payloadHash).toBe(f.fact.payloadHash)
  expect(f.decode).toHaveBeenCalledTimes(2)
  f.snapshot.close()
  const another = createReadonlyQuerySnapshot(f.db)
  await new DrizzleDecisionFactRepository(another.database).getFact(
    factScope,
    f.fact.sourceId,
    f.fact,
  )
  expect(f.decode).toHaveBeenCalledTimes(4)
  another.close()
  await new DrizzleDecisionFactRepository(f.db, true).getFact(factScope, f.fact.sourceId, f.fact)
  await new DrizzleDecisionFactRepository(f.db, true).getFact(factScope, f.fact.sourceId, f.fact)
  expect(f.decode).toHaveBeenCalledTimes(8)
})
it('같은 ID/hash 주장이라도 정확한 raw 본문 변조는 고정 decode memo를 재사용하지 않습니다', async () => {
  const f = setup()
  const decode = f.repo as unknown as {
    parseFactRow(row: Record<string, unknown>): Promise<DecisionFact>
  }
  await decode.parseFactRow(f.row)
  const changed = { ...f.row, payload: { ...f.fact, sourceRecordKey: 'tampered' } }
  await expect(Promise.resolve().then(() => decode.parseFactRow(changed))).rejects.toThrow(
    'DECISION_FACT_HASH_MISMATCH',
  )
  await expect(Promise.resolve().then(() => decode.parseFactRow(changed))).rejects.toThrow(
    'DECISION_FACT_HASH_MISMATCH',
  )
  expect(f.decode).toHaveBeenCalledTimes(6)
  f.snapshot.close()
})
it('행의 scope·고정 열·ingestedAt도 exact key에 포함하며 변조를 거부합니다', async () => {
  const f = setup()
  const decode = f.repo as unknown as {
    parseFactRow(row: Record<string, unknown>): Promise<DecisionFact>
  }
  await decode.parseFactRow(f.row)
  for (const change of [
    { organization_id: '00000000-0000-4000-8000-000000000099' },
    { service_key: 'other' },
    { ingested_at: new Date('2020-01-01T00:00:00Z') },
  ])
    await expect(
      Promise.resolve().then(() => decode.parseFactRow({ ...f.row, ...change })),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  f.snapshot.close()
})
