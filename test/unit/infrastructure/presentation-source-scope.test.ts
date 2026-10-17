import { describe, expect, it } from 'vitest'
import { createPresentationCoverageFeed } from '@/infrastructure/enterprise/presentation-coverage-feed'
import { createPresentationBillingInputs } from '@/infrastructure/enterprise/presentation-billing-inputs'
import {
  billingDemoFixture,
  BILLING_DEMO_FIXTURE_IDS,
} from '@/infrastructure/enterprise/billing-demo-fixtures'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import type { DecisionApplicationCoverageFeedEntry } from '@/application/enterprise/dtos/decision-application-coverage'

const id = (n: number) => `10000000-0000-4000-8000-${n.toString().padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
const input = {
  ...scope,
  sessionId: id(2),
  datasetVersion: 'enterprise-presentation/2026-10-v1',
  origin: 'http://localhost:3210',
}
const entry: DecisionApplicationCoverageFeedEntry = {
  ...scope,
  serviceId: id(3),
  caseId: id(4),
  decisionRecordId: id(5),
  executionPlanRevisionId: id(6),
  executionObservationRevisionId: id(7),
  populationId: 'population',
  cohortId: 'cohort',
  actualAppliedAt: '2026-09-01T00:00:00.000Z',
  appliedCount: '1',
  targetCount: '1',
  countUnit: 'configuration',
  sourceFactRevisionId: id(8),
  sourceId: 'source',
  rightsSourceRevisionId: id(9),
  sourceRecordKey: 'row',
  sourceRevision: '1',
  sourceFactPayloadHash: 'a'.repeat(64),
  producerEventKey: 'event',
  syntheticDependency: true,
}

describe('시연 원천의 조직·세션 범위', () => {
  it('적용 범위를 복사해 반환하고 다른 조직·모드와 같은 키의 다른 입력을 거부한다', async () => {
    const feed = createPresentationCoverageFeed(input),
      key = `presentation-coverage:${'b'.repeat(64)}`
    feed.publish(key, entry)
    expect(await feed.get(scope, key)).toEqual(entry)
    expect(await feed.get(scope, key)).not.toBe(entry)
    await expect(feed.get({ ...scope, organizationId: id(10) }, key)).rejects.toThrow()
    await expect(feed.get({ ...scope, dataMode: 'customer' }, key)).rejects.toThrow()
    expect(() => feed.publish(key, { ...entry, appliedCount: '0' })).toThrow()
    expect(() => feed.publish(key, { ...entry, syntheticDependency: false })).toThrow()
    expect(() => createPresentationCoverageFeed({ ...input, dataMode: 'customer' })).toThrow()
  })
  it('청구 원문을 조직·세션별로 분리하고 등록한 판본으로 다시 읽는다', async () => {
    const hasher = new Sha256Hasher()
    const first = await createPresentationBillingInputs(hasher, input)
    const second = await createPresentationBillingInputs(hasher, { ...input, sessionId: id(11) })
    const fixed = first.fixtureReader.get(first.fixtureId)
    expect(fixed.rawBytesHash).not.toBe(second.fixtureReader.get(second.fixtureId).rawBytesHash)
    expect(first.externalAccountId).not.toBe(second.externalAccountId)
    expect(billingDemoFixture(first.fixtureId, scope.organizationId)).toEqual(fixed)
    expect(() => billingDemoFixture(first.fixtureId, id(10))).toThrow()
    expect(() => first.fixtureReader.get(second.fixtureId)).toThrow()
    await expect(
      createPresentationBillingInputs(hasher, { ...input, datasetVersion: 'unregistered' }),
    ).rejects.toThrow()
  })
  it('기존 청구 예시의 목록과 ID를 유지한다', () => {
    expect(BILLING_DEMO_FIXTURE_IDS).toEqual([
      'B-CASH-BASE',
      'B-CASH-CORRECTED',
      'B-CASH-PARTIAL',
      'B-CASH-TAX-CREDIT',
    ])
    for (const key of BILLING_DEMO_FIXTURE_IDS) expect(billingDemoFixture(key).fixtureId).toBe(key)
  })
})
