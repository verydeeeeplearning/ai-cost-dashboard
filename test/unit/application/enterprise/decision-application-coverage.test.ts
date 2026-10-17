import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { RecordDecisionApplicationCoverage } from '@/application/enterprise/use-cases/record-decision-application-coverage'
import type { DecisionApplicationCoverageFeedEntry } from '@/application/enterprise/dtos/decision-application-coverage'
import type { DecisionApplicationCoverageDocument } from '@/domain/enterprise/decision-application-coverage'
import type { DecisionApplicationCoverageWritePorts } from '@/application/enterprise/ports/decision-application-coverages'
const id = '00000000-0000-4000-8000-000000000001'
function setup() {
  const entry: DecisionApplicationCoverageFeedEntry = {
    organizationId: id,
    dataMode: 'demo',
    serviceId: id,
    caseId: id,
    decisionRecordId: id,
    executionPlanRevisionId: id,
    executionObservationRevisionId: id,
    populationId: 'population',
    cohortId: 'cohort',
    actualAppliedAt: '2026-10-16T00:00:00.000Z',
    appliedCount: '60',
    targetCount: '100',
    countUnit: 'configuration',
    sourceFactRevisionId: id,
    sourceId: id,
    rightsSourceRevisionId: id,
    sourceRecordKey: 'execution:1',
    sourceRevision: 'v1',
    sourceFactPayloadHash: 'a'.repeat(64),
    producerEventKey: 'feed:execution:1',
    syntheticDependency: true,
  }
  const c = {
    actor: {
      kind: 'user' as const,
      userId: id,
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    requestId: 'coverage',
    now: new Date('2026-10-17T00:00:00Z'),
  }
  const stored: DecisionApplicationCoverageDocument[] = [],
    audit = vi.fn(async () => {}),
    requireCurrentSource = vi.fn(async () => {})
  const tx: DecisionApplicationCoverageWritePorts = {
    currentAccess: {
      requireReadAccess: async () => c.actor,
      requireWriteAccess: async () => c.actor,
    },
    sources: { readFeed: async () => entry, requireCurrentSource },
    coverages: {
      getById: async () => stored[0] ?? null,
      findProducerEvent: async () => stored[0] ?? null,
      insert: async (doc) => {
        stored.push(doc)
      },
    },
    audit: { recordCoverage: audit },
  }
  const service = new RecordDecisionApplicationCoverage({
    writerEnabled: true,
    hasher: { sha256Hex: async (x) => createHash('sha256').update(x).digest('hex') },
    ids: { next: () => id },
    unitOfWork: { readSnapshot: async (work) => work(tx), writeSnapshot: async (work) => work(tx) },
  })
  return {
    service,
    c,
    input: {
      scope: { organizationId: id, dataMode: 'demo' as const },
      feedId: 'synthetic-execution-coverage',
      caseId: id,
    },
    entry,
    stored,
    audit,
    requireCurrentSource,
  }
}
describe('합성 원천의 명시 적용 범위 저장', () => {
  it('고정 서버 feed를 한 번 저장하고 재전송은 원천 권리를 다시 검사합니다', async () => {
    const f = setup(),
      first = await f.service.execute(f.c, f.input)
    expect(await f.service.execute(f.c, f.input)).toEqual(first)
    expect(first).toMatchObject({
      appliedCount: '60',
      targetCount: '100',
      syntheticDependency: true,
    })
    expect(f.stored).toHaveLength(1)
    expect(f.audit).toHaveBeenCalledTimes(1)
    expect(f.requireCurrentSource).toHaveBeenCalledTimes(2)
  })
  it('같은 producer event의 수량 변경과 고객 모드 저장을 거부합니다', async () => {
    const f = setup()
    await f.service.execute(f.c, f.input)
    Object.assign(f.entry, { appliedCount: '61' })
    await expect(f.service.execute(f.c, f.input)).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    })
    await expect(
      f.service.execute(f.c, { ...f.input, scope: { ...f.input.scope, dataMode: 'customer' } }),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
})
