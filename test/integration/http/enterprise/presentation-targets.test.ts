import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import {
  createPresentationCaseAccess,
  ExistingPresentationTargetReader,
} from '@/infrastructure/enterprise/presentation-case-target-reader'
import { createProjectHttpFixture } from '../../../support/project-http'
import { ORG_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import { readPresentationDataset } from '@/infrastructure/enterprise/presentation-case-catalog'

describe('사례 대상의 실제 업무 저장과 현재 권한 조회', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })

  async function setup() {
    const dataset = readPresentationDataset()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const services = new BusinessServices({
      ...f.deps,
      unitOfWork,
      capabilities: enterpriseCapabilities({ services: true }),
    })
    const context = {
      actor: await f.deps.currentActor.current(),
      requestId: 'presentation-real-target',
      now: new Date(dataset.referenceAt),
    }
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const create = (key: number) =>
      services.create(context, {
        scope,
        fields: {
          name: dataset.services[key]!.name,
          purpose: dataset.services[key]!.purpose,
          ownerRole: dataset.services[key]!.ownerRole,
          consumerScope: '사내 업무',
          organizationalUnitId: null,
          effectivePeriod: dataset.planningPeriod,
        },
      })
    const first = await create(0)
    const second = await create(1)
    const unused = async (): Promise<never> => {
      throw new Error('이 시험의 대상이 아닙니다.')
    }
    const reader = new ExistingPresentationTargetReader({
      services,
      decisions: { read: unused },
      investments: { read: unused },
      observations: { read: unused, readMeasurement: unused },
    })
    return {
      first,
      second,
      scope,
      context,
      reader,
      access: createPresentationCaseAccess(unitOfWork),
    }
  }

  it('실제 DB에 저장한 업무의 고정 개정과 상태를 반환한다', async () => {
    const s = await setup()
    await s.access.requireRead(s.context, s.scope)
    expect(
      await s.reader.read(s.context, s.scope, {
        kind: 'service',
        entityId: s.first.service.id,
        revisionId: s.first.revision.id,
      }),
    ).toEqual({
      ...s.scope,
      kind: 'service',
      entityId: s.first.service.id,
      revisionId: s.first.revision.id,
      state: 'proposed',
    })
    const saved = await f.database.client.query<{ count: number }>(
      'select count(*)::int as count from business_services where organization_id=$1',
      [ORG_ID],
    )
    expect(saved.rows[0]?.count).toBe(2)
  })

  it('다른 업무의 개정을 조합한 참조를 거부한다', async () => {
    const s = await setup()
    await expect(
      s.reader.read(s.context, s.scope, {
        kind: 'service',
        entityId: s.first.service.id,
        revisionId: s.second.revision.id,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('다른 조직의 고정 ID를 사용해도 업무를 반환하지 않는다', async () => {
    const s = await setup()
    await expect(
      s.reader.read(
        s.context,
        { ...s.scope, organizationId: SECOND_ORG_ID },
        {
          kind: 'service',
          entityId: s.first.service.id,
          revisionId: s.first.revision.id,
        },
      ),
    ).rejects.toBeInstanceOf(Error)
  })
})
