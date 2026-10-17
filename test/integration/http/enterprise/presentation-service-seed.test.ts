import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seedPresentationServices } from '@/infrastructure/enterprise/presentation-service-seed'
import { readPresentationDataset } from '@/infrastructure/enterprise/presentation-case-catalog'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createProjectHttpFixture } from '../../../support/project-http'
import { ORG_ID } from '../../../support/platform-db'

describe('12개 업무의 기존 API를 통한 준비와 재실행', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })

  function setup() {
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const deps = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({ services: true }),
    }
    const input = {
      organizationId: ORG_ID,
      dataMode: 'demo' as const,
      sessionId: '22222222-2222-4222-8222-222222222222',
      origin: 'http://localhost:3210',
      dataset: readPresentationDataset(),
    }
    return { deps, input }
  }

  it('12개 업무와 부서 참조를 저장하고 재실행하면 같은 ID를 반환한다', async () => {
    const { deps, input } = setup()
    const first = await seedPresentationServices(deps, input)
    expect(first.services).toHaveLength(12)
    expect(first.departments).toHaveLength(8)
    expect(first.outcomes).toHaveLength(12)
    const service = await new BusinessServices(deps).read(
      {
        actor: await deps.currentActor.current(),
        requestId: 'prepared-service',
        now: new Date(input.dataset.referenceAt),
      },
      {
        scope: { organizationId: ORG_ID, dataMode: 'demo' },
        serviceId: first.services[0]!.entityId,
      },
    )
    expect(service.revision.lifecycleState).toBe('active')
    expect(service.revision.outcomeDefinitionRevisionIds).toHaveLength(1)
    expect(service.revision.requirementRevisionId).not.toBeNull()
    const counts = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from business_services) services, ' +
            '(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await counts()
    const second = await seedPresentationServices(deps, input)
    expect(second).toEqual(first)
    expect(await counts()).toEqual(before)
    const rows = await f.database.client.query<{
      payload: { name: string; organizationalUnitId: string }
    }>(
      `select r.payload from business_service_revisions r join business_services s
      on s.current_revision_id=r.id where r.organization_id=$1`,
      [ORG_ID],
    )
    expect(rows.rows).toHaveLength(12)
    expect(new Set(rows.rows.map((r) => r.payload.organizationalUnitId)).size).toBe(8)
  })

  it('같은 자료판의 입력을 바꿔 재실행하면 충돌을 반환하고 중복 저장하지 않는다', async () => {
    const { deps, input } = setup()
    await seedPresentationServices(deps, input)
    const changed = structuredClone(input.dataset)
    ;(changed.services[0] as { name: string }).name = '수정된 문의 업무'
    await expect(
      seedPresentationServices(deps, { ...input, dataset: changed }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    const count = await f.database.client.query<{ count: number }>(
      'select count(*)::int as count from business_services',
    )
    expect(count.rows[0]?.count).toBe(12)
  })

  it('중간에 중단된 준비를 같은 키로 재실행하면 완료한 업무를 중복 생성하지 않는다', async () => {
    const { deps, input } = setup()
    await expect(
      seedPresentationServices(deps, {
        ...input,
        onProgress: (event) => {
          if (event.completed === 2) throw new Error('준비 중단 재현')
        },
      }),
    ).rejects.toBeInstanceOf(Error)
    expect(
      (
        await f.database.client.query<{ count: number }>(
          'select count(*)::int as count from business_services',
        )
      ).rows[0]?.count,
    ).toBe(2)
    const resumed = await seedPresentationServices(deps, input)
    expect(resumed.services).toHaveLength(12)
    expect(
      (
        await f.database.client.query<{ count: number }>(
          'select count(*)::int as count from business_services',
        )
      ).rows[0]?.count,
    ).toBe(12)
  })

  it('등록한 부서 참조는 원문을 수정하거나 삭제할 수 없다', async () => {
    const { deps, input } = setup()
    const saved = await seedPresentationServices(deps, input)
    const id = saved.departments[0]!.id
    await expect(
      f.database.client.query(
        'update enterprise_organizational_unit_references set name=$1 where id=$2',
        ['변경한 부서', id],
      ),
    ).rejects.toBeInstanceOf(Error)
    await expect(
      f.database.client.query('delete from enterprise_organizational_unit_references where id=$1', [
        id,
      ]),
    ).rejects.toBeInstanceOf(Error)
    expect(
      (
        await f.database.client.query<{ count: number }>(
          'select count(*)::int as count from enterprise_organizational_unit_references',
        )
      ).rows[0]?.count,
    ).toBe(8)
  })

  it('등록하지 않은 부서 ID의 업무는 저장하지 않는다', async () => {
    const { deps, input } = setup()
    const services = new BusinessServices(deps)
    await expect(
      services.create(
        {
          actor: await deps.currentActor.current(),
          requestId: 'unknown-unit',
          now: new Date(input.dataset.referenceAt),
        },
        {
          scope: { organizationId: ORG_ID, dataMode: 'demo' },
          fields: {
            name: '검토 업무',
            purpose: '등록 부서 확인',
            ownerRole: '업무 담당자',
            consumerScope: '사내 업무',
            effectivePeriod: input.dataset.planningPeriod,
            organizationalUnitId: '33333333-3333-4333-8333-333333333333',
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(
      (
        await f.database.client.query<{ count: number }>(
          'select count(*)::int as count from business_services',
        )
      ).rows[0]?.count,
    ).toBe(0)
  })

  it('외부 호스트와 customer 모드에서는 준비 쓰기를 시작하지 않는다', async () => {
    const { deps, input } = setup()
    await expect(
      seedPresentationServices(deps, { ...input, origin: 'https://outside.test' }),
    ).rejects.toBeInstanceOf(Error)
    await expect(
      seedPresentationServices(deps, { ...input, dataMode: 'customer' as const }),
    ).rejects.toBeInstanceOf(Error)
    expect(
      (
        await f.database.client.query<{ count: number }>(
          'select count(*)::int as count from business_services',
        )
      ).rows[0]?.count,
    ).toBe(0)
  })
})
