import { expect, it, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import {
  createReadonlyQuerySnapshot,
  memoReadonlyFixedProof,
} from '@/infrastructure/db/readonly-query-snapshot'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { Decimal } from '@/domain/value-objects/decimal'

it('같은 RO snapshot의 정확한 원문만 공유하며 반환 값과 현재 권리 판단은 분리합니다', async () => {
  const db = { execute: vi.fn() } as unknown as PlatformDatabase
  const snapshot = createReadonlyQuerySnapshot(db)
  const row = { id: 'same-id', claimedHash: 'same-hash', payload: { value: '1' } }
  const load = vi.fn(async () => ({ values: ['fixed'], amount: Decimal.parse('1.25') }))
  const [first, second] = await Promise.all([
    memoReadonlyFixedProof(snapshot.database, 'workflow', row, load),
    memoReadonlyFixedProof(snapshot.database, 'workflow', row, load),
  ])
  expect(load).toHaveBeenCalledTimes(1)
  first.values.push('changed')
  expect(second.values).toEqual(['fixed'])
  expect(second.amount.toString()).toBe('1.25')
  await memoReadonlyFixedProof(
    snapshot.database,
    'workflow',
    { ...row, payload: { value: 'tampered' } },
    load,
  )
  expect(load).toHaveBeenCalledTimes(2)
  await memoReadonlyFixedProof(snapshot.database, 'tca', row, load)
  expect(load).toHaveBeenCalledTimes(3)
  const currentAccess = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('process denied'))
  const read = async () => {
    const fixed = await memoReadonlyFixedProof(snapshot.database, 'workflow', row, load)
    await currentAccess()
    return fixed
  }
  await read()
  await expect(read()).rejects.toThrow('process denied')
  expect(currentAccess).toHaveBeenCalledTimes(2)
  expect(load).toHaveBeenCalledTimes(3)
})

it('실패·종료·새 snapshot과 쓰기 원본 경로는 검증 결과를 공유하지 않습니다', async () => {
  const db = { execute: vi.fn() } as unknown as PlatformDatabase
  const snapshot = createReadonlyQuerySnapshot(db)
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('invalid body'))
    .mockResolvedValue({ fixed: true })
  await expect(
    memoReadonlyFixedProof(snapshot.database, 'workflow', { id: 'one' }, load),
  ).rejects.toThrow('invalid body')
  await memoReadonlyFixedProof(snapshot.database, 'workflow', { id: 'one' }, load)
  await memoReadonlyFixedProof(snapshot.database, 'workflow', { id: 'one' }, load)
  expect(load).toHaveBeenCalledTimes(2)
  snapshot.close()
  await expect(
    memoReadonlyFixedProof(snapshot.database, 'workflow', { id: 'one' }, load),
  ).rejects.toThrow()
  const next = createReadonlyQuerySnapshot(db)
  await memoReadonlyFixedProof(next.database, 'workflow', { id: 'one' }, load)
  expect(load).toHaveBeenCalledTimes(3)
  await memoReadonlyFixedProof(db, 'workflow', { id: 'one' }, load)
  await memoReadonlyFixedProof(db, 'workflow', { id: 'one' }, load)
  expect(load).toHaveBeenCalledTimes(5)
})

it('ID·주장 해시가 같아도 바뀐 본문은 이전 양수 검증으로 숨기지 않습니다', async () => {
  const snapshot = createReadonlyQuerySnapshot({ execute: vi.fn() } as unknown as PlatformDatabase)
  const row = { id: 'same', hash: 'same', payload: { amount: '100' } }
  await memoReadonlyFixedProof(snapshot.database, 'tca', row, async () => ({ verified: true }))
  const check = vi.fn(async () => {
    throw new Error('tampered body')
  })
  await expect(
    memoReadonlyFixedProof(
      snapshot.database,
      'tca',
      { ...row, payload: { amount: '1000' } },
      check,
    ),
  ).rejects.toThrow('tampered body')
  expect(check).toHaveBeenCalledTimes(1)
})

it('세션·volatile SQL 실행은 고정 검증 memo도 비웁니다', async () => {
  const snapshot = createReadonlyQuerySnapshot({
    execute: vi.fn(async () => ({ rows: [] })),
  } as unknown as PlatformDatabase)
  const load = vi.fn(async () => ({ verified: true }))
  await memoReadonlyFixedProof(snapshot.database, 'workflow', { payload: 'exact' }, load)
  await snapshot.database.execute(sql`select set_config('app.scope','changed',true)`)
  await memoReadonlyFixedProof(snapshot.database, 'workflow', { payload: 'exact' }, load)
  expect(load).toHaveBeenCalledTimes(2)
})
