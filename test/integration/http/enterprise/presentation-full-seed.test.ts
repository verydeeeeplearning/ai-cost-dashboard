import { afterEach, describe, expect, it } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { prepareFullPresentation } from '../../../support/presentation-full-seed'
import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'
import { ReadPresentationCases } from '@/application/enterprise/use-cases/read-presentation-cases'
import { createPresentationCaseAccess } from '@/infrastructure/enterprise/presentation-case-target-reader'

describe('전체 사례의 고정 참조와 조회 준비', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('60개 사례를 현재 권한으로 읽고 완료한 준비를 반복해도 감사 기록을 추가하지 않는다', async () => {
    f = await createPresentationFixture({ requestNow: () => new Date() })
    const root = enterpriseTestArtifactDirectory('full-presentation')
    const full = await prepareFullPresentation(f, root, (phase) => console.log('FULL_SEED', phase))
    expect(full.receipt.state).toBe('ready')
    expect(full.receipt.bindings).toHaveLength(60)
    expect(full.receipt.bindings.every((b) => b.reads?.length)).toBe(true)
    const reader = new ReadPresentationCases({
      dataset: f.dataset,
      catalog: full.catalog,
      access: createPresentationCaseAccess(f.deps.unitOfWork),
      targets: full.targets,
    })
    const context = {
      actor: await f.deps.currentActor.current(),
      requestId: f.deps.requestId(),
      now: new Date(),
    }
    const first = await reader.execute(context, { ...f.input, limit: 50 })
    const second = await reader.execute(context, { ...f.input, limit: 50, page: 2 })
    expect(first.total).toBe(60)
    expect(new Set([...first.items, ...second.items].map((r) => r.key)).size).toBe(60)
    const count = async () =>
      (await f.database.client.query('select count(*)::int n from audit_events')).rows
    const before = await count()
    const again = await prepareFullPresentation(f, root, () => {
      throw new Error('완료한 단계를 다시 실행했습니다.')
    })
    expect(again.receipt).toEqual(full.receipt)
    expect(await count()).toEqual(before)
  }, 360000)
})
