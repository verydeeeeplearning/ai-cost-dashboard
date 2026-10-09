// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { serverPersistentCommandKey } from '@/app/enterprise/server/server-persistent-command-key'
beforeEach(() => {
  sessionStorage.clear()
  vi.stubGlobal('crypto', webcrypto)
})
it('같은 scope/body의 재방문과 동시 호출은 UUID를 재사용하고 저장소에는 금액·원문을 남기지 않는다', async () => {
  const body = {
    organizationId: 'organization-a',
    sourceText: 'sensitive synthetic source',
    amount: '12345.67',
  }
  const [first, second] = await Promise.all([
    serverPersistentCommandKey('billing', body),
    serverPersistentCommandKey('billing', body),
  ])
  expect(first).toBe(second)
  expect(
    await serverPersistentCommandKey('billing', {
      amount: '12345.67',
      sourceText: body.sourceText,
      organizationId: body.organizationId,
    }),
  ).toBe(first)
  expect(JSON.stringify(Object.entries(sessionStorage))).not.toContain('12345.67')
  expect(JSON.stringify(Object.entries(sessionStorage))).not.toContain(body.sourceText)
  expect(
    await serverPersistentCommandKey('billing', { ...body, organizationId: 'organization-b' }),
  ).not.toBe(first)
  expect(await serverPersistentCommandKey('billing', { ...body, amount: '30' })).not.toBe(first)
})
