import { describe, expect, it, vi } from 'vitest'
import { createSyntheticDecisionFeeds } from '@/infrastructure/enterprise/synthetic-decision-fact-feed'
import {
  decisionFactSchema,
  decisionFactHash,
} from '@/infrastructure/persistence/decision-fact-schema'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { planDecisionFactFeeds } from '@/application/enterprise/use-cases/plan-decision-fact-feeds'
import type { DecisionFactFeed } from '@/application/enterprise/ports/decision-fact-feed'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { decisionScope as scope, uid } from '../../domain/enterprise/decision-fixtures'

async function setup(profile: 'integrated' | 'split' = 'integrated', seed = 'commerce-a') {
  let now = '2026-10-10T00:00:00.000Z'
  const result = await createSyntheticDecisionFeeds({
    scope,
    seed,
    profile,
    clock: { now: () => now },
    publicReader: new BundledEnterprisePublicEvidenceReader(),
    publicRequests: [
      { kind: 'gpu_price', revisionId: 'gpu-prices-2026-10', entryId: 'aws-h100-on-demand' },
    ],
  })
  return {
    ...result,
    advance: (value: string) => {
      now = value
    },
  }
}
async function all(feed: DecisionFactFeed, through = '2026-10-10T00:00:00.000Z') {
  const { source } = await feed.describe(scope)
  let cursor: string | null = null
  const records: DecisionFact[] = []
  for (let page = 0; page < 100; page++) {
    const batch = await feed.readBatch({ scope, sourceId: source.id, cursor, through, limit: 17 })
    records.push(...batch.records)
    if (!batch.hasMore) return { records, cursor: batch.nextCursor }
    expect(batch.nextCursor).not.toBe(cursor)
    cursor = batch.nextCursor
  }
  throw new Error('합성 공급 페이지가 종료되지 않았습니다.')
}

describe('같은 입력 포트의 합성 기업 원천 공급', () => {
  it('기존 통합 원천과 품질 추가 원천이 같은 계약으로 필요한 사실을 공급한다', async () => {
    for (const profile of ['integrated', 'split'] as const) {
      const company = await setup(profile)
      const descriptors = await Promise.all(company.feeds.map((f) => f.describe(scope)))
      const catalog = {
        scope,
        connections: descriptors.map((d) => d.connection),
        sources: descriptors.map((d) => d.source),
      }
      const plan = planDecisionFactFeeds(scope, catalog, 'quality_review')
      expect(plan.missingFactKinds).toEqual([])
      expect(plan.connectionIds).toHaveLength(profile === 'integrated' ? 1 : 2)
      const facts = (await Promise.all(company.feeds.map((f) => all(f)))).flatMap((v) => v.records)
      expect(new Set(facts.map((v) => v.serviceKey))).toEqual(
        new Set(['customer-support', 'policy-search', 'product-content']),
      )
      expect(
        new Set(facts.filter((v) => v.kind === 'usage').map((v) => v.effectivePeriod.start)).size,
      ).toBe(6)
      expect(
        facts.every((v) => v.syntheticDependency && v.sourceKind === 'synthetic_fixture'),
      ).toBe(true)
      for (const fact of facts) expect(decisionFactSchema.parse(fact)).toEqual(fact)
    }
  })
  it('같은 seed·순서 변경·JSON 재조회에서도 키와 정규화 hash가 같다', async () => {
    const a = await setup(),
      b = await setup(),
      c = await setup('integrated', 'commerce-b')
    const aa = await all(a.feeds[0]!),
      bb = await all(b.feeds[0]!),
      cc = await all(c.feeds[0]!)
    expect(aa).toEqual(bb)
    expect(new Set(cc.records.map((v) => v.sourceRecordKey))).not.toEqual(
      new Set(aa.records.map((v) => v.sourceRecordKey)),
    )
    for (const value of [...aa.records].reverse()) {
      expect(decisionFactHash(JSON.parse(JSON.stringify(value)))).toBe(value.payloadHash)
      expect(value).not.toHaveProperty('totalCost')
      expect(value).not.toHaveProperty('successRate')
    }
  })
  it('정확한 공개 고정 참조는 가상 요금으로 바꾸지 않고 사용권 상태를 유지한다', async () => {
    const company = await setup()
    const actual = await new BundledEnterprisePublicEvidenceReader().readFixed({
      kind: 'gpu_price',
      revisionId: 'gpu-prices-2026-10',
      entryId: 'aws-h100-on-demand',
    })
    expect(company.publicReferences).toEqual([actual])
    expect(company.publicReferences[0]?.syntheticDependency).toBe(false)
    expect(company.publicReferences[0]?.rights).toBe('unconfirmed')
    expect(company.syntheticDependency).toBe(true)
  })
  it('고객 endpoint를 호출하지 않는다', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('고객 연결 금지'))
    try {
      const company = await setup()
      await all(company.feeds[0]!)
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      fetch.mockRestore()
    }
  })
  it('분모·품질·공수 미확인을0으로 만들지 않는다', async () => {
    const company = await setup(),
      { records } = await all(company.feeds[0]!)
    const unknown = records.filter(
      (v) => v.kind === 'outcome' && v.data.qualityPassedCount === null,
    )
    expect(unknown.length).toBeGreaterThan(0)
    expect(unknown.every((v) => v.completeness === 'partial' && v.missingFields.length > 0)).toBe(
      true,
    )
    expect(records.some((v) => v.kind === 'labor' && v.data.minutes === null)).toBe(true)
  })
  it('늦은 청구·정정과 다음 기간은 cursor를 이어서 수신하고 과거 hash를 유지한다', async () => {
    const company = await setup(),
      feed = company.feeds[0]!,
      before = await all(feed)
    const old = new Map(
      before.records.map((v) => [v.sourceRecordKey + ':' + v.sourceRevision, v.payloadHash]),
    )
    company.advance('2026-11-10T00:00:00.000Z')
    const { source } = await feed.describe(scope)
    const next = await feed.readBatch({
      scope,
      sourceId: source.id,
      cursor: before.cursor,
      through: '2026-11-10T00:00:00.000Z',
      limit: 500,
    })
    expect(next.records.some((v) => v.operation === 'correct')).toBe(true)
    expect(next.records.some((v) => v.kind === 'execution' && v.data.state === 'applied')).toBe(
      true,
    )
    expect(next.records.some((v) => v.kind === 'execution' && v.data.state === 'rolled_back')).toBe(
      true,
    )
    expect(
      next.records.some(
        (v) => v.kind === 'usage' && v.effectivePeriod.start === '2026-09-30T15:00:00.000Z',
      ),
    ).toBe(true)
    const after = await all(feed, '2026-11-10T00:00:00.000Z')
    for (const value of after.records) {
      const previous = old.get(value.sourceRecordKey + ':' + value.sourceRevision)
      if (previous) expect(value.payloadHash).toBe(previous)
    }
  })
  it('다른 조직·mode·원천·cursor와 미래 조회를 거부한다', async () => {
    const company = await setup(),
      feed = company.feeds[0]!,
      { source } = await feed.describe(scope)
    const request = {
      scope,
      sourceId: source.id,
      cursor: null,
      through: '2026-10-10T00:00:00.000Z',
      limit: 20,
    }
    await expect(
      feed.readBatch({ ...request, scope: { ...scope, dataMode: 'customer' } }),
    ).rejects.toThrow()
    await expect(feed.readBatch({ ...request, sourceId: 'different' })).rejects.toThrow()
    await expect(feed.readBatch({ ...request, cursor: 'made-up' })).rejects.toThrow()
    await expect(feed.readBatch({ ...request, through: '2027-01-01T00:00:00Z' })).rejects.toThrow()
    await expect(feed.readBatch({ ...request, limit: 0 })).rejects.toThrow()
  })
  it('호출자의 scope 객체 변경이 생성한 원천의 조직을 바꾸지 않는다', async () => {
    const mutableScope = { ...scope }
    const company = await createSyntheticDecisionFeeds({
      scope: mutableScope,
      seed: 'scope-isolation',
      profile: 'integrated',
      clock: { now: () => '2026-10-10T00:00:00Z' },
      publicReader: new BundledEnterprisePublicEvidenceReader(),
      publicRequests: [],
    })
    mutableScope.organizationId = uid(999)
    await expect(company.feeds[0]!.describe(scope)).resolves.toHaveProperty('source')
    await expect(company.feeds[0]!.describe(mutableScope)).rejects.toThrow()
  })
})
