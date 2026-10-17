import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import type {
  PresentationCaseBinding,
  PresentationScreen,
  PresentationTarget,
} from '@/application/enterprise/dtos/presentation-cases'
import { readPresentationDataset } from '@/infrastructure/enterprise/presentation-case-catalog'
import { FilePresentationCaseCatalog } from '@/infrastructure/enterprise/file-presentation-case-catalog'
import {
  preparePresentationSeed,
  type PresentationPreparationStep,
} from '@/infrastructure/enterprise/presentation-seed-coordinator'
import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
function setup() {
  const dataset = readPresentationDataset()
  const services = dataset.services.map((s, i) => ({
    key: s.key,
    entityId: uuid(100 + i),
    revisionId: uuid(200 + i),
  }))
  const input = {
    organizationId: uuid(1),
    dataMode: 'demo' as const,
    sessionId: uuid(2),
    datasetVersion: dataset.version,
    services,
  }
  const kinds: Partial<Record<PresentationScreen, PresentationTarget['kind']>> = {
    operations: 'service',
    resources: 'resource',
    contracts: 'contract',
    portfolio: 'portfolio',
    actuals: 'measurement',
    commercial: 'commercial_plan',
  }
  const bindings: PresentationCaseBinding[] = dataset.cases.map((c, i) => {
    const service = services.find((s) => s.key === c.serviceKey)!
    const kind = kinds[c.primaryScreen] ?? 'decision'
    return {
      catalogKey: c.key,
      serviceId: service.entityId,
      period: dataset.planningPeriod,
      target: {
        kind,
        entityId: kind === 'service' ? service.entityId : uuid(300 + i),
        revisionId: kind === 'service' ? service.revisionId : uuid(400 + i),
      },
    }
  })
  const catalog = new FilePresentationCaseCatalog(
    enterpriseTestArtifactDirectory('seed-coordinator'),
  )
  const deps = { catalog, verify: vi.fn(async () => {}), now: () => dataset.referenceAt }
  const step = (
    id: string,
    rows: readonly PresentationCaseBinding[],
  ): PresentationPreparationStep => ({
    id,
    inputHash: '1'.repeat(64),
    caseKeys: rows.map((b) => b.catalogKey),
    execute: vi.fn(async () => rows),
  })
  return { input, bindings, catalog, deps, step }
}
it('단계 실패를 보존하고 재개할 때 완료한 단계는 다시 실행하지 않습니다', async () => {
  const f = setup()
  const first = f.step('first', f.bindings.slice(0, 1))
  const second = f.step('second', f.bindings.slice(1, 2))
  vi.mocked(second.execute).mockRejectedValueOnce(new Error('중간 단계 실패'))
  await expect(preparePresentationSeed(f.deps, f.input, [first, second])).rejects.toThrow(
    '중간 단계 실패',
  )
  const failed = await f.catalog.inspect(f.input)
  expect(failed?.receipt.state).toBe('failed')
  expect(failed?.receipt.bindings).toEqual(f.bindings.slice(0, 1))
  expect(failed?.receipt.completedSteps).toContain('running:second:' + second.inputHash)
  const resumed = await preparePresentationSeed(f.deps, f.input, [first, second])
  expect(first.execute).toHaveBeenCalledTimes(1)
  expect(second.execute).toHaveBeenCalledTimes(2)
  expect(resumed.receipt.bindings).toEqual(f.bindings.slice(0, 2))
  expect(resumed.receipt.state).toBe('preparing')
  const before = await readFile(f.catalog.filePath(f.input), 'utf8')
  await expect(
    preparePresentationSeed(f.deps, f.input, [first, { ...second, inputHash: '2'.repeat(64) }]),
  ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  expect(await readFile(f.catalog.filePath(f.input), 'utf8')).toBe(before)
})
it('전체 60개가 검증된 뒤에만 ready를 저장하며 재조회는 generation을 늘리지 않습니다', async () => {
  const f = setup(),
    all = f.step('all', f.bindings)
  const first = await preparePresentationSeed(f.deps, f.input, [all])
  expect(first.receipt.state).toBe('ready')
  expect(first.receipt.bindings).toHaveLength(60)
  const again = await preparePresentationSeed(f.deps, f.input, [all])
  expect(all.execute).toHaveBeenCalledTimes(1)
  expect(again).toEqual(first)
  expect(f.deps.verify).toHaveBeenCalledTimes(120)
  const added = f.step('added', [])
  await expect(preparePresentationSeed(f.deps, f.input, [all, added])).rejects.toMatchObject({
    code: 'FINGERPRINT_CHANGED',
  })
  expect(added.execute).not.toHaveBeenCalled()
  expect(await f.catalog.inspect(f.input)).toEqual(first)
})
it('실행 대상 검증이 실패하면 완료 참조를 추가하지 않습니다', async () => {
  const f = setup(),
    one = f.step('one', f.bindings.slice(0, 1))
  f.deps.verify.mockRejectedValueOnce(new Error('현재 대상 조회 거부'))
  await expect(preparePresentationSeed(f.deps, f.input, [one])).rejects.toThrow(
    '현재 대상 조회 거부',
  )
  const saved = await f.catalog.inspect(f.input)
  expect(saved?.receipt.state).toBe('failed')
  expect(saved?.receipt.bindings).toEqual([])
  expect(saved?.receipt.completedSteps).not.toContain('done:one:' + one.inputHash)
})
it('실패한 단계의 입력 해시를 바꾸거나 현재 권한을 잃으면 기존 원문을 보존합니다', async () => {
  const f = setup(),
    one = f.step('one', f.bindings.slice(0, 1))
  vi.mocked(one.execute).mockRejectedValueOnce(new Error('실행 도중 중단'))
  const input = { ...f.input, origin: 'http://localhost:3210' }
  await expect(preparePresentationSeed(f.deps, input, [one])).rejects.toThrow('실행 도중 중단')
  const before = await readFile(f.catalog.filePath(f.input), 'utf8')
  await expect(
    preparePresentationSeed(f.deps, input, [{ ...one, inputHash: '2'.repeat(64) }]),
  ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  expect(await readFile(f.catalog.filePath(f.input), 'utf8')).toBe(before)
  const completed = await preparePresentationSeed(f.deps, input, [one])
  const completeBytes = await readFile(f.catalog.filePath(f.input), 'utf8')
  f.deps.verify.mockRejectedValueOnce(new Error('현재 권한 회수'))
  await expect(preparePresentationSeed(f.deps, input, [one])).rejects.toThrow('현재 권한 회수')
  expect(await readFile(f.catalog.filePath(f.input), 'utf8')).toBe(completeBytes)
  expect((await f.catalog.inspect(f.input))?.generation).toBe(completed.generation)
})
it('단계가 선언하지 않은 사례를 반환하거나 입력 서비스 개정을 바꾸면 거부합니다', async () => {
  const f = setup(),
    one = f.step('one', f.bindings.slice(0, 1))
  vi.mocked(one.execute).mockResolvedValueOnce(f.bindings.slice(1, 2))
  await expect(preparePresentationSeed(f.deps, f.input, [one])).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
  const before = await readFile(f.catalog.filePath(f.input), 'utf8')
  await expect(
    preparePresentationSeed(
      f.deps,
      {
        ...f.input,
        services: f.input.services.map((s, i) => (i === 0 ? { ...s, revisionId: uuid(999) } : s)),
      },
      [one],
    ),
  ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  expect(await readFile(f.catalog.filePath(f.input), 'utf8')).toBe(before)
})
