import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { makeDecisionFact } from '../../../support/decision-facts'
import type { DecisionFeedMappingRevision } from '@/domain/enterprise/decision-feed-mapping'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import type { EnterpriseScope } from '@/domain/enterprise/context'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
function setup() {
  const facts = ['first', 'second'].map((sourceRecordKey) => makeDecisionFact({ sourceRecordKey }))
  const scope = { organizationId: facts[0]!.organizationId, dataMode: 'demo' as const }
  const mapping: DecisionFeedMappingRevision = {
    ...scope,
    id: id(10),
    entityId: id(11),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'a'.repeat(64),
    createdBy: id(12),
    createdAt: '2026-09-01T00:00:00.000Z',
    sourceId: facts[0]!.sourceId,
    serviceKey: facts[0]!.serviceKey,
    reason: '합성 단위 시험',
    syntheticDependency: true,
    segments: [
      {
        period: facts[0]!.effectivePeriod,
        moneyMinorUnit: '1',
        quantityMinorUnit: '1',
        recipients: [{ serviceId: id(1), serviceRevisionId: id(2), share: '1' }],
      },
    ],
  }
  const current = vi.fn(async (): Promise<DecisionFeedMappingRevision | null> => mapping)
  const access = vi.fn(async () => undefined)
  const tx = {
    currentAccess: { requireReadAccess: access },
    services: {
      getById: vi.fn(async () => ({ id: id(1), currentRevisionId: id(2) })),
      getRevision: vi.fn(async () => ({ id: id(2), entityId: id(1) })),
    },
    feedMappings: { listCurrentForService: vi.fn(async () => [mapping]), current },
    facts: {
      getCheckpoint: vi.fn(async () => ({ lastBatchId: id(3), dataThrough: null })),
      getReceipt: vi.fn(async () => ({ receivedAt: '2026-10-02T00:00:00.000Z', hasMore: false })),
      listServiceCandidates: vi.fn(async () => facts),
      readLineage: vi.fn(async (_scope: EnterpriseScope, _source: string, fact: DecisionFact) => ({
        current: fact,
        revisions: [fact],
        state: 'current',
        syntheticDependency: true,
        issues: [],
        missingParents: [],
      })),
      getFact: vi.fn(async (_scope: EnterpriseScope, _source: string, fact: DecisionFact) => ({
        id: id(fact.sourceRecordKey === 'first' ? 20 : 21),
        fact,
      })),
    },
  } as unknown as EnterpriseReadPorts
  const readSnapshot = vi.fn(async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>) =>
    work(tx),
  )
  const reader = new ReadDecisionServiceInputs({
    unitOfWork: { readSnapshot } as unknown as EnterpriseUnitOfWork,
    hasher: { sha256Hex: async (text) => createHash('sha256').update(text).digest('hex') },
  })
  const context = {
    actor: { kind: 'anonymous' as const },
    requestId: id(30),
    now: new Date('2026-10-03T00:00:00Z'),
  }
  const input = { scope, serviceId: id(1), period: facts[0]!.effectivePeriod }
  return { reader, tx, current, access, input, context, mapping, facts, readSnapshot }
}
it('동일 호출의 같은 원천·업무 키만 매핑 조회를 공유하고 각 근거 권리는 다시 검사합니다', async () => {
  const f = setup()
  const value = await f.reader.execute(f.context, f.input)
  expect(value.entries).toHaveLength(2)
  expect(f.current).toHaveBeenCalledTimes(1)
  expect(f.access).toHaveBeenCalledTimes(5)
  expect(f.readSnapshot).toHaveBeenCalledTimes(2)
})
it('같은 reader와 같은 transaction의 다음 호출에는 current 매핑을 다시 조회합니다', async () => {
  const f = setup()
  await f.reader.execute(f.context, f.input, f.tx)
  f.current.mockResolvedValueOnce({ ...f.mapping, id: id(40), payloadHash: 'b'.repeat(64) })
  const next = await f.reader.execute(f.context, f.input, f.tx)
  expect(f.current).toHaveBeenCalledTimes(2)
  expect(next.entries.every((entry) => entry.mapping?.id === id(40))).toBe(true)
})
it('매핑이 이미 조회됐어도 다음 근거의 현재 권리 회수는 전체 결과를 거부합니다', async () => {
  const f = setup()
  f.access.mockImplementation(async () => {
    if (f.access.mock.calls.length === 4) throw new PlatformError('FORBIDDEN')
  })
  await expect(f.reader.execute(f.context, f.input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(f.current).toHaveBeenCalledTimes(1)
})
it('다른 업무 키의 매핑과 그 대상 개정은 별도로 확인합니다', async () => {
  const f = setup()
  f.facts[1] = makeDecisionFact({ sourceRecordKey: 'second', serviceKey: 'other' })
  f.current
    .mockResolvedValueOnce(f.mapping)
    .mockResolvedValueOnce({ ...f.mapping, id: id(40), serviceKey: 'other' })
  const value = await f.reader.execute(f.context, f.input)
  expect(f.current).toHaveBeenCalledTimes(2)
  expect(value.entries.find((entry) => entry.fact?.sourceRecordKey === 'first')?.mapping?.id).toBe(
    f.mapping.id,
  )
  expect(value.entries.find((entry) => entry.fact?.sourceRecordKey === 'second')?.mapping?.id).toBe(
    id(40),
  )
  expect(f.tx.services.getRevision).toHaveBeenCalledTimes(3)
})
it('조회 실패를 다음 호출에 보존하지 않습니다', async () => {
  const f = setup()
  f.current.mockRejectedValueOnce(new PlatformError('INTEGRITY_VIOLATION'))
  await expect(f.reader.execute(f.context, f.input, f.tx)).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
  const next = await f.reader.execute(f.context, f.input, f.tx)
  expect(next.entries).toHaveLength(2)
  expect(f.current).toHaveBeenCalledTimes(2)
})
it('현재 매핑 부재도 같은 조회 안에서만 공유하며 다음 호출에 새 매핑을 확인합니다', async () => {
  const f = setup()
  f.current.mockResolvedValueOnce(null)
  const missing = await f.reader.execute(f.context, f.input, f.tx)
  expect(missing.entries.every((entry) => entry.mapping === null)).toBe(true)
  expect(missing.entries.every((entry) => entry.issues.includes('TARGET_UNMAPPED'))).toBe(true)
  const next = await f.reader.execute(f.context, f.input, f.tx)
  expect(next.entries.every((entry) => entry.mapping?.id === f.mapping.id)).toBe(true)
  expect(f.current).toHaveBeenCalledTimes(2)
})
it('다음 호출의 다른 조직은 이전 매핑 조회 결과를 사용하지 않습니다', async () => {
  const f = setup()
  await f.reader.execute(f.context, f.input, f.tx)
  f.current.mockClear()
  const otherScope = { ...f.input.scope, organizationId: id(99) }
  f.facts.splice(
    0,
    f.facts.length,
    ...f.facts.map((fact) => makeDecisionFact({ ...fact, ...otherScope })),
  )
  f.current.mockResolvedValue({ ...f.mapping, ...otherScope })
  await f.reader.execute(
    f.context,
    { ...f.input, scope: { ...f.input.scope, organizationId: id(99) } },
    f.tx,
  )
  expect(f.current).toHaveBeenCalledOnce()
  expect(f.current).toHaveBeenCalledWith(
    { ...f.input.scope, organizationId: id(99) },
    f.mapping.sourceId,
    f.mapping.serviceKey,
  )
})
