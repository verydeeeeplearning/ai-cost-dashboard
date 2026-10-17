import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assertEnterpriseTestStorageBudget,
  enterpriseDiskLimits,
  enterpriseTestStorageBytes,
} from '../../support/enterprise-test-storage-budget.mjs'

type Entry =
  | { kind: 'file'; size: number }
  | { kind: 'directory'; children: string[] }
  | { kind: 'symbolic-link' | 'junction' }

const fs = vi.hoisted(() => ({
  entries: new Map<string, Entry>(),
  faults: new Map<string, Error>(),
  calls: [] as string[],
  active: 0,
  peak: 0,
  lstat: vi.fn(),
  readdir: vi.fn(),
}))
vi.mock('node:fs/promises', () => ({ lstat: fs.lstat, readdir: fs.readdir }))

async function operation<T>(name: string, path: string, result: () => T): Promise<T> {
  fs.calls.push(`${name}:${path}`)
  fs.active += 1
  fs.peak = Math.max(fs.peak, fs.active)
  try {
    await Promise.resolve()
    await Promise.resolve()
    const fault = fs.faults.get(`${name}:${path}`)
    if (fault) throw fault
    return result()
  } finally {
    fs.active -= 1
  }
}

beforeEach(() => {
  fs.entries.clear()
  fs.faults.clear()
  fs.calls.length = 0
  fs.active = 0
  fs.peak = 0
  fs.lstat.mockReset().mockImplementation((path: string) =>
    operation('lstat', path, () => {
      const entry = fs.entries.get(path)
      if (!entry) throw Object.assign(new Error('없는 시험 경로'), { code: 'ENOENT' })
      return {
        size: entry.kind === 'file' ? entry.size : 0,
        isDirectory: () => entry.kind === 'directory',
        isSymbolicLink: () => entry.kind === 'symbolic-link' || entry.kind === 'junction',
      }
    }),
  )
  fs.readdir.mockReset().mockImplementation((path: string) =>
    operation('readdir', path, () => {
      const entry = fs.entries.get(path)
      if (entry?.kind !== 'directory') throw new Error('디렉터리 이외의 경로를 읽었습니다.')
      return entry.children
    }),
  )
})

describe('누적 시험 자료의 정확한 크기와 파일 작업 상한', () => {
  it('넓고 깊은 트리도 합계를 보존하며 전체 동시 파일 작업을 32개 안에서 병렬 처리한다', async () => {
    const root = 'fake-storage'
    const branches = Array.from({ length: 64 }, (_, index) => `branch-${index}`)
    fs.entries.set(root, { kind: 'directory', children: branches })
    let expected = 0
    for (const [index, branch] of branches.entries()) {
      const directory = join(root, branch)
      const names = Array.from({ length: 35 }, (_, file) => `retained-${file}`)
      fs.entries.set(directory, { kind: 'directory', children: [...names, 'nested'] })
      for (const [file, name] of names.entries()) {
        const size = index * 35 + file
        fs.entries.set(join(directory, name), { kind: 'file', size })
        expected += size
      }
      const nested = join(directory, 'nested')
      fs.entries.set(nested, { kind: 'directory', children: ['deeper'] })
      fs.entries.set(join(nested, 'deeper'), { kind: 'directory', children: ['last'] })
      fs.entries.set(join(nested, 'deeper', 'last'), { kind: 'file', size: 7 })
      expected += 7
    }
    expect(await enterpriseTestStorageBytes(root)).toBe(expected)
    expect(fs.peak).toBeGreaterThan(1)
    expect(fs.peak).toBeLessThanOrEqual(32)
    const paths = fs.calls.filter((call) => call.startsWith('lstat:'))
    expect(new Set(paths).size).toBe(fs.entries.size)
    expect(paths).toHaveLength(fs.entries.size)
    expect(fs.active).toBe(0)
  })

  it('일반 파일과 실제 0 bytes를 보존하고 없는 루트나 자식만 0으로 센다', async () => {
    fs.entries.set('zero', { kind: 'file', size: 0 })
    fs.entries.set('retained', { kind: 'file', size: 43 })
    fs.entries.set('root', { kind: 'directory', children: ['missing', 'zero'] })
    fs.entries.set(join('root', 'zero'), { kind: 'file', size: 0 })
    expect(await enterpriseTestStorageBytes('zero')).toBe(0)
    expect(await enterpriseTestStorageBytes('retained')).toBe(43)
    expect(await enterpriseTestStorageBytes('absent')).toBe(0)
    expect(await enterpriseTestStorageBytes('root')).toBe(0)
    expect(fs.readdir.mock.calls.map(([path]) => path)).toEqual(['root'])
  })

  it.each(['symbolic-link', 'junction'] as const)(
    '%s는 크기가 0이어도 목적지를 읽기 전에 거부한다',
    async (kind) => {
      fs.entries.set('link', { kind })
      await expect(enterpriseTestStorageBytes('link')).rejects.toThrow('TEST_STORAGE_LINK')
      expect(fs.calls).toEqual(['lstat:link'])
      expect(fs.readdir).not.toHaveBeenCalled()
    },
  )

  it.each(['lstat', 'readdir'] as const)(
    '%s의 ENOENT 이외 오류를 성공이나 가짜 0으로 바꾸지 않는다',
    async (name) => {
      fs.entries.set('root', { kind: 'directory', children: [] })
      const fault = Object.assign(new Error('읽기 실패 원문'), { code: 'EACCES' })
      fs.faults.set(`${name}:root`, fault)
      await expect(enterpriseTestStorageBytes('root')).rejects.toBe(fault)
    },
  )

  it('승인된 120GB·512MiB·8개·16GiB 상한을 유지하고 정확한 합계에 예약량을 더해 거부한다', async () => {
    expect(enterpriseDiskLimits).toEqual({
      maxFixtures: 8,
      minFreeBytes: 16 * 1024 ** 3,
      maxFixtureBytes: 512 * 1024 ** 2,
      maxTotalBytes: 120_000_000_000,
    })
    fs.entries.set('fixed', { kind: 'file', size: 120_000_000_000 })
    await expect(assertEnterpriseTestStorageBudget('fixed')).resolves.toMatchObject({
      logicalBytes: 120_000_000_000,
    })
    await expect(assertEnterpriseTestStorageBudget('fixed', 1)).rejects.toThrow(
      'TEST_STORAGE_TOTAL',
    )
  })
})
