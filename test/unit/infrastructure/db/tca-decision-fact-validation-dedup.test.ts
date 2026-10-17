import { afterEach, expect, it, vi } from 'vitest'
import { DrizzleTcaDecisionFactInputReader } from '@/infrastructure/db/repositories/tca-decision-fact-input-reader'
import { DrizzleDecisionFactRepository } from '@/infrastructure/db/repositories/decision-fact-repository'
import { DrizzleDecisionFeedMappingRepository } from '@/infrastructure/db/repositories/decision-feed-mapping-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { decisionFactEconomicEventId } from '@/application/enterprise/decision-service-costs-v1'
import { makeDecisionFact } from '../../../support/decision-facts'
import { fixture, id } from '../../domain/tca/ledger-fixture'
import type { DecisionFeedMappingRevision } from '@/domain/enterprise/decision-feed-mapping'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
afterEach(() => vi.restoreAllMocks())
async function setup() {
  const { boundary, ledger } = fixture()
  const scope = { organizationId: boundary.organizationId, dataMode: boundary.dataMode }
  const usage = makeDecisionFact({
    ...scope,
    effectivePeriod: boundary.period,
    sourceRecordKey: 'usage',
  })
  const bills = ['100', '200'].map((amount, index) =>
    makeDecisionFact({
      ...scope,
      effectivePeriod: boundary.period,
      kind: 'billing',
      sourceRecordKey: `bill-${index}`,
      provenanceRefs: [
        {
          sourceId: usage.sourceId,
          sourceRecordKey: usage.sourceRecordKey,
          sourceRevision: usage.sourceRevision,
        },
      ],
      data: {
        economicEventKey: `event-${index}`,
        usageRecordKey: usage.sourceRecordKey,
        amount,
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: false,
        paidAt: null,
      },
    }),
  )
  const mapping: DecisionFeedMappingRevision = {
    ...scope,
    id: id(800),
    entityId: id(801),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'b'.repeat(64),
    createdAt: '2026-10-04T00:00:00Z',
    createdBy: id(2),
    sourceId: usage.sourceId,
    serviceKey: usage.serviceKey,
    reason: '합성 단일 함수 검증',
    syntheticDependency: true,
    segments: [
      {
        period: boundary.period,
        moneyMinorUnit: '1',
        quantityMinorUnit: '1',
        recipients: [{ serviceId: id(5), serviceRevisionId: id(6), share: '1' }],
      },
    ],
  }
  const entries = [usage, ...bills].map((fact, index) => ({
    id: id(900 + index),
    fact,
    ingestedAt: index === 0 ? '2026-10-06T00:00:00Z' : '2026-10-04T00:00:00Z',
    parentPresent: null,
  }))
  const getFact = vi
    .spyOn(DrizzleDecisionFactRepository.prototype, 'getFact')
    .mockImplementation(
      async (_scope, _source, key) =>
        entries.find(
          (v) =>
            v.fact.sourceRecordKey === key.sourceRecordKey &&
            v.fact.sourceRevision === key.sourceRevision,
        ) ?? null,
    )
  vi.spyOn(DrizzleDecisionFactRepository.prototype, 'getFacts').mockImplementation(
    async (scope, sourceId, refs) => {
      const unique = new Map<string, Awaited<ReturnType<typeof getFact>>>()
      for (const ref of refs) {
        const key = canonicalJson([ref.sourceRecordKey, ref.sourceRevision])
        if (!unique.has(key)) unique.set(key, await getFact(scope, sourceId, ref))
      }
      return refs.map(
        (ref) => unique.get(canonicalJson([ref.sourceRecordKey, ref.sourceRevision])) ?? null,
      )
    },
  )
  const getMapping = vi
    .spyOn(DrizzleDecisionFeedMappingRepository.prototype, 'getRevision')
    .mockResolvedValue(mapping)
  const hasher = new NodeSha256Hasher()
  const lines: CostLineRevision[] = await Promise.all(
    bills.map(async (fact, index) => {
      if (fact.kind !== 'billing') throw new Error('billing fixture')
      const own = {
        sourceId: fact.sourceId,
        sourceRecordKey: fact.sourceRecordKey,
        sourceRevision: fact.sourceRevision,
        payloadHash: fact.payloadHash,
      }
      return {
        ...ledger.lines[0]!,
        id: id(950 + index),
        schemaVersion: 3,
        sourceLineKey: `decision-fact:${await hasher.sha256Hex(canonicalJson([fact.sourceId, fact.data.economicEventKey]))}`,
        economicEventId: await decisionFactEconomicEventId(scope, fact, hasher),
        origin: 'organization_record',
        cashDate: null,
        recurrence: 'metered',
        servicePeriod: boundary.period,
        originalAmount: calculatedCost(Money.of(Decimal.parse(fact.data.amount), 'KRW')),
        sourceDecisionFact: {
          policyVersion: 'decision-fact-costs/1',
          inputFingerprint: 'c'.repeat(64),
          fact: { ...own, recordId: entries[index + 1]!.id },
          mapping: { revisionId: mapping.id, payloadHash: mapping.payloadHash },
          dependencies: [
            {
              sourceId: usage.sourceId,
              sourceRecordKey: usage.sourceRecordKey,
              sourceRevision: usage.sourceRevision,
              payloadHash: usage.payloadHash,
              recordId: entries[0]!.id,
            },
          ],
          history: [own],
          limitations: [],
        },
      }
    }),
  )
  return {
    boundary,
    lines,
    getFact,
    getMapping,
    reader: new DrizzleTcaDecisionFactInputReader({} as PlatformDatabase),
  }
}
it('단일 validate 안의 같은 fact와 mapping 조회만 공유하며 다음 호출은 다시 읽는다', async () => {
  const f = await setup()
  await f.reader.validate(f.boundary, f.lines)
  expect(f.getFact).toHaveBeenCalledTimes(3)
  expect(f.getMapping).toHaveBeenCalledTimes(1)
  await f.reader.validate(f.boundary, f.lines)
  expect(f.getFact).toHaveBeenCalledTimes(6)
  expect(f.getMapping).toHaveBeenCalledTimes(2)
})
it.each(['hash', 'recordId', 'time'] as const)(
  '조회가 공유되어도 각 ref의 %s 대사는 생략하지 않는다',
  async (kind) => {
    const f = await setup(),
      line = f.lines[1]!,
      source = line.sourceDecisionFact!
    const changed: CostLineRevision =
      kind === 'time'
        ? { ...line, createdAt: '2026-10-05T00:00:00Z' }
        : {
            ...line,
            sourceDecisionFact: {
              ...source,
              dependencies: source.dependencies.map((ref) => ({
                ...ref,
                ...(kind === 'hash' ? { payloadHash: 'f'.repeat(64) } : { recordId: id(999) }),
              })),
            },
          }
    await expect(f.reader.validate(f.boundary, [f.lines[0]!, changed])).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  },
)

it('단일 batch에서 필요한 고정 fact가 누락되면 비용 입력 검증을 거부합니다', async () => {
  const f = await setup()
  f.getFact.mockResolvedValueOnce(null)
  await expect(f.reader.validate(f.boundary, f.lines)).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
})
