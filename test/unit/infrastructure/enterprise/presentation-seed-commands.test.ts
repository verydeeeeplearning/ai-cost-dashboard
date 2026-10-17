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
  it('조건 변경 요청을 원래 준비와 분리하고 같은 변경은 재시도 키를 보존합니다', async () => {
    const hasher = new Sha256Hasher()
    const original = createPresentationSeedCommands(hasher, input)
    const a = createPresentationSeedCommands(hasher, { ...input, commandNamespace: 'edit:first' })
    const retry = createPresentationSeedCommands(hasher, {
      ...input,
      commandNamespace: 'edit:first',
    })
    const b = createPresentationSeedCommands(hasher, { ...input, commandNamespace: 'edit:second' })
    expect(await a.stable('source', 'CS-A01')).toBe(await retry.stable('source', 'CS-A01'))
    expect(await a.stable('source', 'CS-A01')).not.toBe(await original.stable('source', 'CS-A01'))
    expect(await b.stable('source', 'CS-A01')).not.toBe(await a.stable('source', 'CS-A01'))
    expect(() =>
      createPresentationSeedCommands(hasher, { ...input, commandNamespace: '' }),
    ).toThrow()
  })
  it('TCA 경로만 같은 조직의 입력7 demo 본문을 허용한다', async () => {
    const commands = createPresentationSeedCommands(new Sha256Hasher(), input)
    const handler = vi.fn(async () => Response.json({ ok: true }))
    const path = `/api/organizations/${input.organizationId}/enterprise/tca-evaluations/preview`
    const tca = { organizationId: input.organizationId, dataMode: 'demo' }
    expect(
      await commands.send(
        handler,
        path,
        { organizationId: input.organizationId },
        { scenario: { schemaVersion: 7, tca } },
        'tca-preview',
        'CS-C01',
      ),
    ).toEqual({ ok: true })
    for (const bad of [
      { ...tca, dataMode: 'customer' },
      { ...tca, organizationId: input.sessionId },
    ])
      await expect(
        commands.send(
          handler,
          path,
          { organizationId: input.organizationId },
          { scenario: { schemaVersion: 7, tca: bad } },
          'tca-preview',
          'CS-C01',
        ),
      ).rejects.toMatchObject({ code: 'DATA_MODE_MISMATCH' })
    await expect(
      commands.send(
        handler,
        path.replace('tca-evaluations/preview', 'services'),
        { organizationId: input.organizationId },
        { scenario: { schemaVersion: 7, tca } },
        'tca-preview',
        'CS-C01',
      ),
    ).rejects.toMatchObject({ code: 'DATA_MODE_MISMATCH' })
    expect(handler).toHaveBeenCalledTimes(1)
  })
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
