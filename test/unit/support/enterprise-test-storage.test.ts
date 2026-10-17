import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  EnterpriseDiskFixtureBudget,
  enterpriseDiskLimits,
  assertEnterpriseTestStorageBudget,
} from '../../support/enterprise-test-storage'

describe('새 시험 디스크의 공유 상한과 원본 보존', () => {
  it('DB 종료 뒤 같은 누적 루트와 상한을 독립 프로세스로 전량 확인하고 원본을 보존한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'enterprise-storage-postflight-'))
    const budget = new EnterpriseDiskFixtureBudget(randomUUID(), root, async () => 100 * 1024 ** 3)
    const directory = await budget.reserve('closed-oracle')
    const bytes = Buffer.alloc(42, 7),
      path = join(directory, 'retained.bin')
    await writeFile(path, bytes, { flag: 'wx' })
    await budget.closed(directory, 'closed-oracle')
    const receipt = (await readdir(budget.directory)).find((name) =>
      name.startsWith('postflight-closed-'),
    )
    expect(receipt).toBeDefined()
    const checked = JSON.parse(await readFile(join(budget.directory, receipt!), 'utf8'))
    expect(checked).toMatchObject({
      root,
      maxTotalBytes: enterpriseDiskLimits.maxTotalBytes,
      additionalBytes: 0,
      guardParentPid: process.pid,
      directory,
      purpose: 'closed-oracle',
    })
    expect(checked.logicalBytes).toBeGreaterThan(42)
    expect(checked.guardPid).not.toBe(process.pid)
    expect(await readFile(path)).toEqual(bytes)
  })
  it('이전 실행들이 누적 상한을 넘으면 새 실행 폴더도 만들지 않고 기존 bytes를 보존한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'enterprise-storage-total-')),
      previous = join(root, randomUUID())
    await mkdir(previous)
    const file = join(previous, 'retained.bin'),
      original = Buffer.alloc(128, 7)
    await writeFile(file, original, { flag: 'wx' })
    const before = await readdir(root),
      budget = new EnterpriseDiskFixtureBudget(randomUUID(), root, async () => 100 * 1024 ** 3, 127)
    await expect(budget.reserve('new-oracle')).rejects.toThrow('TEST_STORAGE_TOTAL')
    expect(await readdir(root)).toEqual(before)
    expect(await readFile(file)).toEqual(original)
    await expect(assertEnterpriseTestStorageBudget(root, 0, 128)).resolves.toMatchObject({
      logicalBytes: 128,
    })
    await expect(assertEnterpriseTestStorageBudget(root, 1, 128)).rejects.toThrow(
      'TEST_STORAGE_TOTAL',
    )
  })
  it('기존 누적량과 새 fixture의 최대 예약량을 함께 검사한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'enterprise-storage-headroom-')),
      file = join(root, 'retained.json')
    await writeFile(file, 'fixed', { flag: 'wx' })
    const budget = new EnterpriseDiskFixtureBudget(
      randomUUID(),
      root,
      async () => 100 * 1024 ** 3,
      enterpriseDiskLimits.maxFixtureBytes + 4,
    )
    await expect(budget.reserve('new-oracle')).rejects.toThrow('TEST_STORAGE_TOTAL')
    expect(await readdir(root)).toEqual(['retained.json'])
    expect(await readFile(file, 'utf8')).toBe('fixed')
  })
  it('독립 budget들이 동시에 요청해도 합계8개만 예약하고 기존 manifest bytes를 유지한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'enterprise-storage-count-')),
      runId = randomUUID()
    const budgets = [
      new EnterpriseDiskFixtureBudget(runId, root),
      new EnterpriseDiskFixtureBudget(runId, root),
    ]
    const result = await Promise.allSettled(
      Array.from({ length: 32 }, (_, i) => budgets[i % 2]!.reserve('parallel-oracle')),
    )
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(
      enterpriseDiskLimits.maxFixtures,
    )
    const failures = result.filter((r) => r.status === 'rejected')
    expect(failures).toHaveLength(24)
    expect(
      failures.every(
        (r) => r.status === 'rejected' && String(r.reason).includes('TEST_STORAGE_COUNT'),
      ),
    ).toBe(true)
    const header = join(budgets[0]!.directory, 'manifest.json'),
      before = await readFile(header)
    await expect(budgets[1]!.reserve('another-oracle')).rejects.toThrow('TEST_STORAGE_COUNT')
    expect(await readFile(header)).toEqual(before)
    expect((await readdir(budgets[0]!.directory)).filter((n) => /^disk-\d+-/.test(n))).toHaveLength(
      8,
    )
  })
  it('여유가 부족하면 DB 경로를 만들지 않고 차단 이유만 새 manifest에 기록한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'enterprise-storage-space-'))
    const budget = new EnterpriseDiskFixtureBudget(randomUUID(), root, async () => 1024)
    await expect(budget.reserve('durable-oracle')).rejects.toThrow('TEST_STORAGE_SPACE')
    const files = await readdir(budget.directory)
    expect(files.some((n) => n.startsWith('disk-'))).toBe(false)
    expect(files.some((n) => n.startsWith('blocked-space-'))).toBe(true)
  })
  it('경로 이동 입력은 manifest나 DB 생성 전에 거부한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'enterprise-storage-input-'))
    const budget = new EnterpriseDiskFixtureBudget(randomUUID(), root)
    await expect(budget.reserve('../previous-evidence')).rejects.toThrow('고정 시험 purpose')
    expect(await readdir(root)).toEqual([])
  })
})
