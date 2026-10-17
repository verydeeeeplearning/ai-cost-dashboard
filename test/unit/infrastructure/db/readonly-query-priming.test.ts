import { expect, it, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import {
  createReadonlyQuerySnapshot,
  primeReadonlyQueries,
} from '@/infrastructure/db/readonly-query-snapshot'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

const point = (id: string | number = 'one') =>
  sql`select * from enterprise_decision_case_revisions where id=${id} and organization_id=${'org'} and data_mode=${'demo'}`
const bulk = sql`select * from enterprise_decision_case_revisions where organization_id=${'org'} and data_mode=${'demo'} and id in (${'one'},${'missing'})`
const fixture = () => {
  const execute = vi.fn(async () => ({ rows: [{ id: 'one', payload: { value: 'stored' } }] }))
  const database = { execute } as unknown as PlatformDatabase
  return { execute, database, snapshot: createReadonlyQuerySnapshot(database) }
}

it('같은 RO snapshot의 정확한 SELECT만 준비하고 원본 배열과 반환 객체를 분리합니다', async () => {
  const f = fixture()
  const rows = [{ id: 'one', payload: { value: 'stored' } }]
  expect(
    await primeReadonlyQueries(f.snapshot.database, async (read) => {
      await read(bulk)
      return [
        { statement: point(), rows },
        { statement: point('missing'), rows: [] },
      ]
    }),
  ).toBe(true)
  rows[0]!.payload.value = 'changed after preparation'
  const first = await f.snapshot.database.execute(point())
  ;(first.rows[0]!.payload as { value: string }).value = 'caller changed'
  expect((await f.snapshot.database.execute(point())).rows).toEqual([
    { id: 'one', payload: { value: 'stored' } },
  ])
  expect((await f.snapshot.database.execute(point('missing'))).rows).toEqual([])
  expect(f.execute).toHaveBeenCalledTimes(1)
  await f.snapshot.database.execute(point(1))
  await f.snapshot.database.execute(point('1'))
  expect(f.execute).toHaveBeenCalledTimes(3)
  f.snapshot.close()
})

it('일반·쓰기 DB는 준비를 실행하지 않고 기존 cache 결과도 덮어쓰지 않습니다', async () => {
  const f = fixture()
  const prepare = vi.fn(async () => [])
  expect(await primeReadonlyQueries(f.database, prepare)).toBe(false)
  expect(prepare).not.toHaveBeenCalled()
  await f.snapshot.database.execute(point())
  await primeReadonlyQueries(f.snapshot.database, async () => [{ statement: point(), rows: [] }])
  expect((await f.snapshot.database.execute(point())).rows).toHaveLength(1)
  f.snapshot.close()
})

it.each([
  sql`select set_config('app.scope','other',true)`,
  sql`select * from enterprise_decision_case_revisions for update`,
  sql`delete from enterprise_decision_case_revisions`,
])('prepare가 세션·잠금·쓰기 SQL로 backend를 우회하지 못합니다: %s', async (statement) => {
  const f = fixture()
  await expect(
    primeReadonlyQueries(f.snapshot.database, async (read) => {
      await read(statement)
      return []
    }),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  expect(f.execute).not.toHaveBeenCalled()
  f.snapshot.close()
})

it('중복·부적격 준비 키나 prepare 실패는 일부 결과도 게시하지 않습니다', async () => {
  const f = fixture()
  const seed = { statement: point(), rows: [] }
  await expect(
    primeReadonlyQueries(f.snapshot.database, async () => [seed, seed]),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  await expect(
    primeReadonlyQueries(f.snapshot.database, async () => [
      seed,
      { statement: sql`select now()`, rows: [] },
    ]),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  await expect(
    primeReadonlyQueries(f.snapshot.database, async () => {
      throw new Error('prepare failed')
    }),
  ).rejects.toThrow('prepare failed')
  expect((await f.snapshot.database.execute(point())).rows).toHaveLength(1)
  expect(f.execute).toHaveBeenCalledTimes(1)
  f.snapshot.close()
})

it('이미 진행 중인 같은 SELECT의 Promise가 준비 결과보다 우선합니다', async () => {
  const f = fixture()
  let finish!: (value: Awaited<ReturnType<typeof f.execute>>) => void
  f.execute.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const pending = f.snapshot.database.execute(point())
  await primeReadonlyQueries(f.snapshot.database, async () => [{ statement: point(), rows: [] }])
  finish({ rows: [{ id: 'one', payload: { value: 'stored' } }] })
  expect((await pending).rows).toHaveLength(1)
  expect((await f.snapshot.database.execute(point())).rows).toHaveLength(1)
  f.snapshot.close()
})

it.each(['reset', 'close'] as const)(
  '%s 이후 늦은 prepare는 새 결과를 게시하지 않습니다',
  async (mode) => {
    const f = fixture()
    let finish!: (value: { statement: ReturnType<typeof point>; rows: never[] }[]) => void
    const pending = primeReadonlyQueries(
      f.snapshot.database,
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const settled = pending.then(
      (value) => ({ value }),
      (error) => ({ error: String(error) }),
    )
    if (mode === 'reset')
      await f.snapshot.database.execute(sql`select set_config('app.scope','changed',true)`)
    else f.snapshot.close()
    finish([{ statement: point(), rows: [] }])
    if (mode === 'close')
      expect(await settled).toEqual({ error: 'Error: Readonly snapshot closed' })
    else {
      expect(await settled).toEqual({ value: false })
      expect((await f.snapshot.database.execute(point())).rows).toHaveLength(1)
      f.snapshot.close()
    }
  },
)
