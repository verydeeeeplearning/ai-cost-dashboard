import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seedPresentationOperatingCases } from '@/infrastructure/enterprise/presentation-operating-seed'
import { seedPresentationServices } from '@/infrastructure/enterprise/presentation-service-seed'
import { readPresentationDataset } from '@/infrastructure/enterprise/presentation-case-catalog'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { createEnterpriseOperationsRoutes } from '@/infrastructure/http/routes/enterprise-operations-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { recordOperatingAudit } from '@/application/enterprise/use-cases/enterprise-operations'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

describe('여섯 운영 사례의 실제 API·DB 준비', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })

  async function setup() {
    const dataset = readPresentationDataset()
    const basic = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const serviceDeps = {
      ...f.deps,
      unitOfWork: basic,
      idempotency: { ...f.deps.idempotency, unitOfWork: basic },
      capabilities: enterpriseCapabilities({ services: true }),
    }
    const prepared = await seedPresentationServices(serviceDeps, {
      organizationId: ORG_ID,
      dataMode: 'demo',
      sessionId: '22222222-2222-4222-8222-222222222222',
      origin: 'http://localhost:3210',
      dataset,
    })
    const unitOfWork = new DrizzleEnterpriseOperatingUnitOfWork(f.database.db)
    const deps = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({ operations: true }),
      audit: recordOperatingAudit,
    }
    const input = {
      organizationId: ORG_ID,
      dataMode: 'demo' as const,
      sessionId: '22222222-2222-4222-8222-222222222222',
      origin: 'http://localhost:3210',
      datasetVersion: dataset.version,
      services: prepared.services,
    }
    return { deps, input }
  }

  it('채택률·재시도·성장·재투입의 실제 저장 결과와 반복 실행을 확인한다', async () => {
    const { deps, input } = await setup()
    const first = await seedPresentationOperatingCases(deps, input)
    expect(first).toHaveLength(6)
    for (const [key, alternativeMinutes, netMinutes] of [
      ['CS-B01', '154800', '5200'],
      ['CS-B02', '164800', '-4800'],
      ['CS-B03', '160000', '0'],
      ['CS-B06', '156400', '3600'],
    ]) {
      const row = first.find((item) => item.catalogKey === key)!
      expect(row.model.summary).toMatchObject({ time: { alternativeMinutes, netMinutes } })
    }
    expect(first.find((row) => row.catalogKey === 'CS-B04')?.model.summary).toMatchObject({
      time: { calls: '25000', inputTokens: '75000000' },
    })
    const growth = first.find((row) => row.catalogKey === 'CS-B05')!
    expect(growth.baseline?.model.summary).toMatchObject({ time: { inquiries: '10000' } })
    expect(growth.demand.summary).toMatchObject({ served: '12000', queued: '8000' })
    const redeployment = first.find((row) => row.catalogKey === 'CS-B06')!
    expect(redeployment.redeployment?.summary).toMatchObject({
      stageMinutes: { planned: '2400', executed: '0', observed: '0' },
      actualResultStatus: 'not_observed',
    })
    const count = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from enterprise_operating_records) records,' +
            '(select count(*)::int from enterprise_operating_revisions) revisions,' +
            '(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ records: 15, revisions: 16 })
    expect(await seedPresentationOperatingCases(deps, input)).toEqual(first)
    expect(await count()).toEqual(before)
  })

  it('확보 60시간 중 40시간 예약 뒤 30시간을 추가 예약하면 거부한다', async () => {
    const { deps, input } = await setup()
    const saved = await seedPresentationOperatingCases(deps, input)
    const row = saved.find((item) => item.catalogKey === 'CS-B06')!
    const routes = createEnterpriseOperationsRoutes(deps)
    const response = await callRoute(
      routes.redeploymentCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/redeployment-plans`, 'POST', {
        dataMode: 'demo',
        fields: {
          name: '추가 재투입 30시간',
          evidenceRefs: [],
          operatingRevisionId: row.model.revision.id,
          sources: [{ capacityId: 'work-capacity', minutes: '1800' }],
        },
      }),
      { organizationId: ORG_ID },
    )
    expect(response.status).toBe(422)
    expect(
      (
        await f.database.client.query<{ count: number }>(
          'select count(*)::int as count from enterprise_operating_records',
        )
      ).rows[0]?.count,
    ).toBe(15)
  })
})
