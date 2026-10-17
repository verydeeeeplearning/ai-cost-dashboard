import { describe, expect, it, vi } from 'vitest'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { createPresentationSeedCommands } from '@/infrastructure/enterprise/presentation-seed-commands'

const input = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo' as const,
  sessionId: '22222222-2222-4222-8222-222222222222',
  datasetVersion: 'enterprise-presentation/2026-10-v1',
  origin: 'http://localhost:3210',
}
describe('자료 준비 요청의 범위', () => {
  it('조직 API에서도 customer 본문은 실행하지 않는다', async () => {
    const commands = createPresentationSeedCommands(new Sha256Hasher(), input)
    const handler = vi.fn(async () => Response.json({ ok: true }))
    await expect(
      commands.send(
        handler,
        `/api/organizations/${input.organizationId}/enterprise/services`,
        { organizationId: input.organizationId },
        { dataMode: 'customer' },
        'services',
        'U01',
      ),
    ).rejects.toMatchObject({ code: 'DATA_MODE_MISMATCH' })
    expect(handler).not.toHaveBeenCalled()
  })
  it('근거 API는 같은 조직·demo 범위만 전달하고 세션별 멱등 키를 분리한다', async () => {
    const commands = createPresentationSeedCommands(new Sha256Hasher(), input)
    const handler = vi.fn(async () => Response.json({ ok: true }))
    const context = {
      scope: 'organization',
      organizationId: input.organizationId,
      dataMode: 'demo',
    }
    expect(
      await commands.send(
        handler,
        '/api/enterprise/evidence/sources',
        {},
        { context },
        'source',
        'D05',
      ),
    ).toEqual({ ok: true })
    for (const bad of [
      { ...context, dataMode: 'customer' },
      { scope: 'public' },
      { ...context, organizationId: input.sessionId },
    ])
      await expect(
        commands.send(
          handler,
          '/api/enterprise/evidence/sources',
          {},
          { context: bad },
          'source',
          'D05',
        ),
      ).rejects.toMatchObject({ code: 'ORIGIN_MISMATCH' })
    expect(handler).toHaveBeenCalledTimes(1)
    const second = createPresentationSeedCommands(new Sha256Hasher(), {
      ...input,
      sessionId: '33333333-3333-4333-8333-333333333333',
    })
    expect(await second.stable('source', 'D05')).not.toBe(await commands.stable('source', 'D05'))
  })
})
