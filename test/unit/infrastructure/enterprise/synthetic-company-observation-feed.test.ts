import { expect, it } from 'vitest'
import {
  createSyntheticCompanyObservationFeed,
  syntheticCompanyObservationSourceId,
} from '@/infrastructure/enterprise/synthetic-company-observation-feed'

it('새 회사 원천은 독립 원천과 명시한 1000건 모집단·역할 공수·실행 사실을 제공합니다', async () => {
  const scope = {
    organizationId: '00000000-0000-4000-8000-000000000001',
    dataMode: 'demo' as const,
  }
  const feed = await createSyntheticCompanyObservationFeed(
    scope,
    {
      now: () => '2026-10-11T00:00:00.000Z',
    },
    {
      serviceId: '00000000-0000-4000-8000-000000000002',
      period: {
        start: '2026-09-01T00:00:00.000Z',
        end: '2026-10-01T00:00:00.000Z',
        timeZone: 'Asia/Seoul',
      },
    },
  )
  const descriptor = await feed.describe(scope)
  expect(descriptor.source.factKinds).toHaveLength(9)
  const batch = await feed.readBatch({
    scope,
    sourceId: descriptor.source.id,
    through: '2026-10-11T00:00:00.000Z',
    cursor: null,
    limit: 500,
  })
  const rows = batch.records.filter(
    (f) =>
      f.serviceKey === 'customer-support' && f.effectivePeriod.start === '2026-09-01T00:00:00.000Z',
  )
  expect(rows.find((f) => f.kind === 'outcome')?.data).toMatchObject({
    populationId: 'customer-support-company-1000/v3',
    populationCount: '1000',
    eligibleCount: '1000',
    jointPassedCount: '930',
    sampleMethod: 'full_population',
  })
  expect(rows.find((f) => f.kind === 'labor')?.data).toMatchObject({
    roleKey: 'support-reviewer',
    minutes: '9000',
    basis: 'recorded',
  })
  expect(rows.find((f) => f.kind === 'execution')?.data).toMatchObject({
    state: 'applied',
    coverage: '1',
    configurationKey: 'synthetic-api-small',
  })
  expect(rows.every((f) => f.syntheticDependency && f.sourceId === descriptor.source.id)).toBe(true)
})

it('동일 회사·업무·기간의 원천은 재생성해도 같고 다른 업무와 기간은 분리합니다', async () => {
  const scope = {
    organizationId: '00000000-0000-4000-8000-000000000001',
    dataMode: 'demo' as const,
  }
  const pin = {
    serviceId: '00000000-0000-4000-8000-000000000002',
    period: {
      start: '2026-09-01T00:00:00.000Z',
      end: '2026-10-01T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    },
  }
  const id = syntheticCompanyObservationSourceId(scope, pin)
  expect(syntheticCompanyObservationSourceId(scope, structuredClone(pin))).toBe(id)
  expect(
    syntheticCompanyObservationSourceId(scope, {
      ...pin,
      serviceId: '00000000-0000-4000-8000-000000000003',
    }),
  ).not.toBe(id)
  expect(
    syntheticCompanyObservationSourceId(scope, {
      ...pin,
      period: { ...pin.period, start: '2026-10-01T00:00:00.000Z', end: '2026-11-01T00:00:00.000Z' },
    }),
  ).not.toBe(id)
  const feed = await createSyntheticCompanyObservationFeed(
    scope,
    { now: () => '2026-10-11T00:00:00.000Z' },
    pin,
  )
  const request = {
    scope,
    sourceId: id,
    through: '2026-10-11T00:00:00.000Z',
    cursor: null,
    limit: 500,
  }
  const all = await feed.readBatch(request)
  const paged = []
  let cursor: string | null = null
  do {
    const page = await feed.readBatch({ ...request, cursor, limit: 7 })
    paged.push(...page.records)
    cursor = page.nextCursor
    if (!page.hasMore) break
  } while (true)
  expect(paged).toEqual(all.records)
  await expect(feed.readBatch({ ...request, cursor: '없는-원천-커서' })).rejects.toThrow()
})
