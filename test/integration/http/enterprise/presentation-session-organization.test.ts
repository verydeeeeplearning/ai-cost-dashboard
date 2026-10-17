import { it, expect } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { ORG_ID } from '../../../support/platform-db'
import { BusinessServices } from '@/application/enterprise/use-cases/services'

it('새 시연 세션의 조직·업무·현재 역할을 원래 조직과 분리한다', async () => {
  const organizationId = 'a4774f2b-d895-4d44-a31e-7c2e219eed12'
  const f = await createPresentationFixture({ organizationId })
  try {
    expect(f.input.organizationId).toBe(organizationId)
    const actor = await f.deps.currentActor.current()
    expect(actor.kind).toBe('user')
    if (actor.kind === 'user')
      expect(actor.memberships.map((x) => x.organizationId)).toContain(organizationId)
    const rows = await f.database.client.query<{ id: string }>(
      'select id from organizations where id=$1',
      [ORG_ID],
    )
    expect(rows.rows).toHaveLength(0)
    const pin = f.input.services[0]!
    const reader = new BusinessServices(f.deps),
      context = { actor, requestId: crypto.randomUUID(), now: new Date() }
    const value = await reader.read(context, {
      scope: { organizationId, dataMode: 'demo' },
      serviceId: pin.entityId,
      revisionId: pin.revisionId,
    })
    expect(value.revision.organizationId).toBe(organizationId)
    await expect(
      reader.read(context, {
        scope: { organizationId: ORG_ID, dataMode: 'demo' },
        serviceId: pin.entityId,
        revisionId: pin.revisionId,
      }),
    ).rejects.toMatchObject({ code: expect.stringMatching(/FORBIDDEN|NOT_FOUND/) })
  } finally {
    await f.database.close()
  }
})
