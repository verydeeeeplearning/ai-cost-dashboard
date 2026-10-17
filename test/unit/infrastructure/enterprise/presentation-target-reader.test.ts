import { expect, it, vi } from 'vitest'
import { ExistingPresentationTargetReader } from '@/infrastructure/enterprise/presentation-case-target-reader'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'

it('단일 안건도 매번 새 읽기 범위에서 현재 권리를 검사하고 회수 뒤에는 거부합니다', async () => {
  const scope = { organizationId: 'org', dataMode: 'demo' as const }
  const target = { kind: 'decision' as const, entityId: 'case', revisionId: 'revision' }
  const context = { actor: { kind: 'anonymous' as const }, requestId: 'request', now: new Date() }
  const view = { ...scope, ...target, state: 'draft' }
  let allowed = true,
    groups = 0
  const unavailable = async (): Promise<never> => {
    throw new Error('범위 밖 조회')
  }
  const group: EnterpriseUnitOfWork = {
    readSnapshot: unavailable,
    run: unavailable,
    writeSnapshot: unavailable,
  }
  const unitOfWork: EnterpriseUnitOfWork = {
    ...group,
    readGroup: async (work) => {
      groups++
      return work(group)
    },
  }
  const readers = {
    services: { read: unavailable },
    decisions: { read: unavailable },
    investments: { read: unavailable },
    observations: { read: unavailable, readMeasurement: unavailable },
  }
  const reader = new ExistingPresentationTargetReader(readers, {
    unitOfWork,
    create: (actualGroup) => ({
      read: async (actualContext, actualScope, actualTarget) => {
        expect(actualGroup).toBe(group)
        expect(actualContext).toBe(context)
        expect(actualScope).toBe(scope)
        expect(actualTarget).toBe(target)
        if (!allowed) throw new PlatformError('FORBIDDEN')
        return view
      },
    }),
  })
  await expect(reader.read(context, scope, target)).resolves.toEqual(view)
  allowed = false
  await expect(reader.read(context, scope, target)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(groups).toBe(2)
})

it('별도 관측 포트를 쓰는 단일 측정은 묶음에 재진입하지 않고 원래 조회를 사용합니다', async () => {
  const unavailable = async (): Promise<never> => {
    throw new Error('잘못된 포트')
  }
  const scope = { organizationId: 'org', dataMode: 'demo' as const }
  const measured = vi.fn(async () => ({
    revision: { ...scope, entityId: 'dataset', id: 'revision' },
  }))
  const readers = {
    services: { read: unavailable },
    decisions: { read: unavailable },
    investments: { read: unavailable },
    observations: { read: unavailable, readMeasurement: measured },
  } as unknown as ConstructorParameters<typeof ExistingPresentationTargetReader>[0]
  const grouped = vi.fn(unavailable)
  const unitOfWork: EnterpriseUnitOfWork = {
    readSnapshot: unavailable,
    run: unavailable,
    writeSnapshot: unavailable,
    readGroup: grouped,
  }
  const reader = new ExistingPresentationTargetReader(readers, {
    unitOfWork,
    create: () => {
      throw new Error('잘못된 포트')
    },
  })
  await expect(
    reader.read({ actor: { kind: 'anonymous' }, requestId: 'request', now: new Date() }, scope, {
      kind: 'measurement',
      entityId: 'dataset',
      revisionId: 'revision',
    }),
  ).resolves.toEqual({
    ...scope,
    kind: 'measurement',
    entityId: 'dataset',
    revisionId: 'revision',
    state: 'recorded',
  })
  expect(measured).toHaveBeenCalledTimes(1)
  expect(grouped).not.toHaveBeenCalled()
})
