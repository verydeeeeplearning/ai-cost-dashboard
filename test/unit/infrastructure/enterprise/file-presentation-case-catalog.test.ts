import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { FilePresentationCaseCatalog } from '@/infrastructure/enterprise/file-presentation-case-catalog'
import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'

const key = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo' as const,
  sessionId: '22222222-2222-4222-8222-222222222222',
  datasetVersion: 'enterprise-presentation/2026-10-v1',
}
const receipt = (steps: readonly string[] = []): PresentationSeedReceipt => ({
  ...key,
  format: 'enterprise-presentation-seed/1',
  createdAt: '2026-10-16T00:00:00Z',
  state: 'preparing',
  completedSteps: steps,
  services: [],
  bindings: [],
})
const location = () => enterpriseTestArtifactDirectory('presentation-receipt')

it('같은 저장 경로를 다시 열어 준비 진행과 generation을 복원합니다', async () => {
  const root = location(),
    first = new FilePresentationCaseCatalog(root)
  expect(await first.get(key)).toBeNull()
  const saved = await first.save(receipt(['services']), 0)
  expect(saved.generation).toBe(1)
  const reopened = new FilePresentationCaseCatalog(root)
  expect(await reopened.get(key)).toEqual(receipt(['services']))
  expect(await reopened.inspect(key)).toEqual(saved)
  expect(await reopened.save(receipt(['services']), 1)).toEqual(saved)
  await expect(reopened.save(receipt(['services', 'A']), 0)).rejects.toMatchObject({
    code: 'REVISION_CONFLICT',
  })
})
it('두 writer가 같은 이전 generation을 덮어쓰지 않습니다', async () => {
  const root = location(),
    one = new FilePresentationCaseCatalog(root),
    two = new FilePresentationCaseCatalog(root)
  await one.save(receipt(), 0)
  const results = await Promise.allSettled([
    one.save(receipt(['A']), 1),
    two.save(receipt(['B']), 1),
  ])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
  const saved = await one.inspect(key)
  expect(saved?.generation).toBe(2)
  expect(saved?.receipt.completedSteps).toHaveLength(1)
})
it('손상 원문과 미지원 형식을 자동 삭제하거나 새 자료로 바꾸지 않습니다', async () => {
  const root = location(),
    store = new FilePresentationCaseCatalog(root)
  await store.save(receipt(), 0)
  const file = store.filePath(key)
  await writeFile(file, '{broken', 'utf8')
  await expect(store.get(key)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  await expect(store.save(receipt(['A']), 0)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  expect(await readFile(file, 'utf8')).toBe('{broken')
  await writeFile(file, JSON.stringify({ format: 'presentation-receipt-file/99' }), 'utf8')
  await expect(store.get(key)).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
})
it('조직·세션을 분리하고 경로 이탈·고객 모드·불완전 ready를 거부합니다', async () => {
  const root = location(),
    store = new FilePresentationCaseCatalog(root)
  await store.save(receipt(), 0)
  expect(await store.get({ ...key, sessionId: '33333333-3333-4333-8333-333333333333' })).toBeNull()
  expect(
    await store.get({ ...key, organizationId: '44444444-4444-4444-8444-444444444444' }),
  ).toBeNull()
  expect(() => store.filePath({ ...key, dataMode: 'customer' })).toThrow()
  expect(() => new FilePresentationCaseCatalog('../outside-presentation')).toThrow()
  expect(() => store.filePath({ ...key, sessionId: '../../other' })).toThrow()
  await expect(store.save({ ...receipt(), state: 'ready' }, 1)).rejects.toThrow()
  const raw = JSON.parse(await readFile(store.filePath(key), 'utf8'))
  raw.receipt.sessionId = '33333333-3333-4333-8333-333333333333'
  await writeFile(store.filePath(key), JSON.stringify(raw), 'utf8')
  await expect(store.get(key)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})
it('중단된 쓰기 lock을 임의 회수하거나 원문을 덮어쓰지 않습니다', async () => {
  const root = location(),
    store = new FilePresentationCaseCatalog(root)
  await mkdir(root, { recursive: true })
  await writeFile(join(root, 'owner-note.txt'), '보존', 'utf8')
  await writeFile(store.filePath(key) + '.lock', 'interrupted-writer', 'utf8')
  await expect(store.save(receipt(), 0)).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  expect(await readFile(store.filePath(key) + '.lock', 'utf8')).toBe('interrupted-writer')
  expect(await readFile(join(root, 'owner-note.txt'), 'utf8')).toBe('보존')
})
