import { describe, expect, it } from 'vitest'
import {
  decisionFactSchema,
  decisionFactHash,
  parseDecisionFact,
} from '@/infrastructure/persistence/decision-fact-schema'
import { makeDecisionFact } from '../../../support/decision-facts'

const usage = makeDecisionFact()
const reference = {
  sourceId: usage.sourceId,
  sourceRecordKey: usage.sourceRecordKey,
  sourceRevision: usage.sourceRevision,
  payloadHash: usage.payloadHash,
}
const billing = () => ({
  ...usage,
  kind: 'billing',
  sourceRecordKey: 'bill',
  provenanceRefs: [
    {
      sourceId: usage.sourceId,
      sourceRecordKey: usage.sourceRecordKey,
      sourceRevision: usage.sourceRevision,
    },
  ],
  data: {
    economicEventKey: 'event',
    usageRecordKey: usage.sourceRecordKey,
    amount: '100',
    currency: 'KRW',
    recognitionBasis: 'period_cost',
    chargeType: 'usage',
    estimated: true,
    paidAt: null,
    coverage: {
      policy: 'uniform_quantity/1',
      populationKey: 'requests',
      unit: 'request',
      start: '0',
      end: '100',
      moneyMinorUnit: '1',
      usage: reference,
    },
  },
})
describe('후방 호환 명시적 청구 수량 범위', () => {
  it('고정 usage 근거를 가진 coverage를 저장형식과 hash에 보존한다', () => {
    const normalized = decisionFactSchema.parse(billing())
    const fixed = { ...normalized, payloadHash: decisionFactHash(normalized) }
    expect(parseDecisionFact(fixed)).toEqual(fixed)
    expect(fixed.kind === 'billing' && fixed.data.coverage?.end).toBe('100')
  })
  it('범위 없는 기존 payload에 새 필드를 채우지 않고 기존 hash를 유지한다', () => {
    const candidate = billing()
    const { coverage: omitted, ...data } = candidate.data
    void omitted
    const original = decisionFactSchema.parse({
      ...candidate,
      provenanceRefs: [
        {
          sourceId: usage.sourceId,
          sourceRecordKey: usage.sourceRecordKey,
          sourceRevision: usage.sourceRevision,
        },
      ],
      data,
    })
    const hash = decisionFactHash(original)
    const roundTrip = parseDecisionFact({ ...original, payloadHash: hash })
    expect(roundTrip.kind === 'billing' && Object.hasOwn(roundTrip.data, 'coverage')).toBe(false)
    expect(decisionFactHash(roundTrip)).toBe(hash)
  })
  it('근거 없는 범위·잘못된 좌표·null coverage를 거부한다', () => {
    const candidate = billing()
    expect(decisionFactSchema.safeParse({ ...candidate, provenanceRefs: [] }).success).toBe(false)
    for (const coverage of [
      { ...candidate.data.coverage, end: '1.5' },
      { ...candidate.data.coverage, moneyMinorUnit: '3' },
      { ...candidate.data.coverage, moneyMinorUnit: '0' },
    ]) {
      expect(
        decisionFactSchema.safeParse({ ...candidate, data: { ...candidate.data, coverage } })
          .success,
      ).toBe(false)
    }
    expect(
      decisionFactSchema.safeParse({
        ...candidate,
        data: { ...candidate.data, coverage: { ...candidate.data.coverage, end: '0' } },
      }).success,
    ).toBe(false)
    expect(
      decisionFactSchema.safeParse({ ...candidate, data: { ...candidate.data, coverage: null } })
        .success,
    ).toBe(false)
  })
})
