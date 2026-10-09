import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  EnterpriseDiskFixtureBudget,
  enterpriseDiskLimits,
} from '../../support/enterprise-test-storage'

describe('새 시험 디스크의 공유 상한과 원본 보존', () => {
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
