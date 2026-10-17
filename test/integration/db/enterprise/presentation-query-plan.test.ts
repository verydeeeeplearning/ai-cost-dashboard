import { expect, it, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { createTestDatabase } from '../../../support/db'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { readReadonlyQueryFingerprints } from '@/infrastructure/db/readonly-query-batch'
import {
  createReadonlyQuerySnapshot,
  memoReadonlyFixedProof,
  readonlyQuerySnapshotDiagnostics,
  primeReadonlyQueries,
  type ReadonlyQueryPlan,
} from '@/infrastructure/db/readonly-query-snapshot'
import { PlatformError } from '@/application/platform/platform-errors'

it('DB 지문은 금액·JSON·배열·날짜·bytes·NULL·boolean을 대사하며 실제 값은 원래 드라이버로 읽습니다', async () => {
  const database = await createTestDatabase()
  try {
    await database.client
      .exec(`create table enterprise_batch_probe(id int, amount numeric, stamp timestamptz, payload jsonb, names text[], bytes bytea, missing text, truth boolean, falsehood boolean);
      insert into enterprise_batch_probe values (1,12345678901234567890.123456789012345678,'2026-10-17T00:00:00Z','{"amount":"9007199254740993","nested":[true,null]}','{"a,b","quote\\\""}',decode('00ff','hex'),null,true,false)`)
    await database.db.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read only`)
      const statement = sql`select * from enterprise_batch_probe where id=${1}`
      const expected = await db.execute(statement)
      const recipes = [{ key: 'values', statement, fields: expected.fields }]
      const first = await readReadonlyQueryFingerprints(db, recipes)
      expect(first.get('values')).toMatch(/^[a-f0-9]{64}$/)
      expect(await readReadonlyQueryFingerprints(db, recipes)).toEqual(first)
      const changed = await readReadonlyQueryFingerprints(db, [
        {
          ...recipes[0]!,
          statement: sql`select id,amount,stamp,payload,names,bytes,missing,false as truth,falsehood from enterprise_batch_probe where id=${1}`,
        },
      ])
      expect(changed.get('values')).not.toBe(first.get('values'))
      const actual = await db.execute(statement)
      expect(actual).toEqual(expected)
      expect(actual.rows[0]!.amount).toBe('12345678901234567890.123456789012345678')
      expect(actual.rows[0]!.truth).toBe(true)
      expect(actual.rows[0]!.falsehood).toBe(false)
    })
  } finally {
    await database.close()
  }
})

it('준비한 원시 행의 의존 질의와 매개변수를 고정하며 추적 밖의 SELECT에는 다음 묶음 proof를 공유하지 않습니다', async () => {
  const database = await createTestDatabase()
  const reports: { batchFallbacks?: number; proofsReused?: boolean }[] = []
  readonlyQuerySnapshotDiagnostics.report = (value) => reports.push(value)
  try {
    await database.client
      .exec(`create table enterprise_batch_seed(id int primary key, names text[], amount text);
      insert into enterprise_batch_seed values(1,array['read'],'100')`)
    const names = ['read'],
      verify = vi.fn(async () => ({ fixed: true }))
    async function read(plan?: ReadonlyQueryPlan) {
      return database.db.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        const snapshot = createReadonlyQuerySnapshot(db, { trackQueries: true })
        try {
          if (plan) await snapshot.warm(plan)
          const source = sql`select * from enterprise_batch_seed where names=${sql.param(plan ? ['read'] : names)}::text[]`
          const single = sql`select * from enterprise_batch_seed where id=${1}`
          await primeReadonlyQueries(snapshot.database, async (read) => [
            { statement: single, rows: (await read(source)).rows },
          ])
          const result = await snapshot.database.execute(single)
          expect(result.rows[0]!.amount).toBe('100')
          await memoReadonlyFixedProof(snapshot.database, 'fact', result.rows[0], verify)
          if (plan) {
            expect(reports.at(-1)?.batchFallbacks ?? 0).toBe(0)
            await snapshot.database.execute(
              sql`select relname from pg_catalog.pg_class where relname=${'enterprise_batch_seed'}`,
            )
            expect(await snapshot.capturePlan()).toBeNull()
            return null
          }
          return await snapshot.capturePlan()
        } finally {
          snapshot.close()
        }
      })
    }
    const first = await read()
    expect(first).not.toBeNull()
    names.push('changed-after-request')
    await read(first!)
    expect(verify).toHaveBeenCalledTimes(1)
    expect(reports.at(-1)).toMatchObject({
      batchFallbacks: 0,
      proofsReused: true,
      queryPlanComplete: false,
    })
  } finally {
    readonlyQuerySnapshotDiagnostics.report = undefined
    await database.close()
  }
})

it('의존 행을 매번 대사하고 현재 권리를 다시 판단하여 자식 훼손과 시간 경과를 거부합니다', async () => {
  const database = await createTestDatabase()
  const reports: { batchFallbacks?: number; proofsReused?: boolean }[] = []
  readonlyQuerySnapshotDiagnostics.report = (value) => reports.push(value)
  try {
    await database.client
      .exec(`create table enterprise_batch_parent(id int primary key, payload jsonb);
      create table enterprise_batch_child(id int primary key, amount text);
      insert into enterprise_batch_parent values(1,'{"id":2,"hash":"fixed","expiresAt":100}');
      insert into enterprise_batch_child values(2,'100')`)
    let now = 0
    const verify = vi.fn(async (db: PlatformDatabase) => {
      const child = await db.execute(sql`select * from enterprise_batch_child where id=${2}`)
      if (child.rows[0]!.amount !== '100') throw new PlatformError('INTEGRITY_VIOLATION')
      return { fixed: true, expiresAt: 100 }
    })
    async function read(plan?: ReadonlyQueryPlan) {
      return database.db.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        const snapshot = createReadonlyQuerySnapshot(db, { trackQueries: true })
        try {
          if (plan) await (snapshot.warm as (plan: ReadonlyQueryPlan) => Promise<void>)(plan)
          const row = await snapshot.database.execute(
            sql`select * from enterprise_batch_parent where id=${1}`,
          )
          const proof = await memoReadonlyFixedProof(snapshot.database, 'fact', row.rows[0], () =>
            verify(snapshot.database),
          )
          if (now >= proof.expiresAt) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
          const captured = await snapshot.capturePlan()
          expect(captured).not.toBeNull()
          return captured!
        } finally {
          snapshot.close()
        }
      })
    }
    const first = await read(),
      second = await read(first)
    expect(verify).toHaveBeenCalledTimes(1)
    expect(reports.at(-1)).toMatchObject({ batchFallbacks: 0, proofsReused: true })
    now = 100
    await expect(read(second)).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(verify).toHaveBeenCalledTimes(1)
    now = 0
    await database.client.query('update enterprise_batch_child set amount=$1 where id=$2', [
      '999',
      2,
    ])
    await expect(read(second)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(verify).toHaveBeenCalledTimes(2)
    expect(reports.at(-1)).toMatchObject({ batchFallbacks: 0, proofsReused: false })
  } finally {
    readonlyQuerySnapshotDiagnostics.report = undefined
    await database.close()
  }
})
