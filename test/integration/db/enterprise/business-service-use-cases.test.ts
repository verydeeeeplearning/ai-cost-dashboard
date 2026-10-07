import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import type { Actor } from '@/domain/platform/access/authorize'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const actor: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: null,
  memberships: [],
  platformRoles: [],
}
const context = { actor, requestId: 'services-db', now: new Date('2026-10-07T01:00:00Z') }
const fields = {
  name: '문의 응대',
  purpose: '고객 문의의 정확한 완료',
  ownerRole: '고객 운영',
  consumerScope: '국내 상담',
  organizationalUnitId: null,
  effectivePeriod: {
    start: '2026-10-01T00:00:00Z',
    end: '2027-01-01T00:00:00Z',
    timeZone: 'Asia/Seoul',
  },
}

describe('업무 생성·개정의 실제 저장 연결', () => {
  let database: TestDatabase
  let services: BusinessServices
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    services = new BusinessServices({
      unitOfWork: new DrizzleEnterpriseUnitOfWork(database.db),
      hasher: new Sha256Hasher(),
      ids: { next: randomUUID },
      capabilities: enterpriseCapabilities({ services: true }),
    })
  })
  afterEach(async () => database.close())

  it('서버가 ID와 첫 개정을 생성하며 고정 조회·목록·감사를 연결한다', async () => {
    const created = await services.create(context, { scope, fields })
    expect(created.service).toMatchObject({
      ...scope,
      generation: 1,
      currentRevisionId: created.revision.id,
      createdBy: USER_ID,
    })
    expect(created.revision).toMatchObject({
      name: fields.name,
      lifecycleState: 'proposed',
      revisionNo: 1,
      parentRevisionId: null,
    })
    expect(created.revision.payloadHash).toMatch(/^[a-f0-9]{64}$/)
    expect(
      await services.read(context, {
        scope,
        serviceId: created.service.id,
        revisionId: created.revision.id,
      }),
    ).toEqual(created)
    expect(await services.list(context, { scope, limit: 20 })).toEqual([created])
    expect(
      (
        await database.client.query(
          "select details from audit_events where action='enterprise.service.created'",
        )
      ).rows,
    ).toEqual([{ details: { revisionId: created.revision.id, generation: 1, dataMode: 'demo' } }])
  })

  it('오래된 기대 head를 거부하고 과거 이름·해시·금액 참조를 유지한다', async () => {
    const first = await services.create(context, { scope, fields })
    const command = {
      scope,
      serviceId: first.service.id,
      expectedRevisionId: first.revision.id,
      expectedGeneration: 1,
      fields: { ...fields, name: '국내 고객 문의' },
    }
    const second = await services.revise(
      { ...context, now: new Date('2026-10-07T02:00:00Z') },
      command,
    )
    expect(second.service.generation).toBe(2)
    expect(second.revision.parentRevisionId).toBe(first.revision.id)
    await expect(services.revise(context, command)).rejects.toMatchObject({
      code: 'STALE_REVISION',
    })
    expect(
      (
        await services.read(context, {
          scope,
          serviceId: first.service.id,
          revisionId: first.revision.id,
        })
      ).revision,
    ).toEqual(first.revision)
    expect(
      (await database.client.query('select id from business_service_revisions')).rows,
    ).toHaveLength(2)
  })

  it('저장 비활성·권한 회수·자료 모드 혼합에서 부분 행을 만들지 않는다', async () => {
    const disabled = new BusinessServices({
      unitOfWork: new DrizzleEnterpriseUnitOfWork(database.db),
      hasher: new Sha256Hasher(),
      ids: { next: randomUUID },
      capabilities: enterpriseCapabilities(),
    })
    await expect(disabled.create(context, { scope, fields })).rejects.toMatchObject({
      code: 'ENGINE_VERSION_UNAVAILABLE',
    })
    const first = await services.create(context, { scope, fields })
    await expect(
      services.read(context, {
        scope: { ...scope, dataMode: 'customer' },
        serviceId: first.service.id,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await database.client.query(
      "update memberships set roles=array['viewer']::text[] where user_id=$1 and organization_id=$2",
      [USER_ID, ORG_ID],
    )
    await expect(services.create(context, { scope, fields })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect((await database.client.query('select id from business_services')).rows).toHaveLength(1)
  })
})
