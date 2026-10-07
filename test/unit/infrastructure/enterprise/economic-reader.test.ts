import { randomUUID, createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { parseEconomicEvaluationResult1 } from '@/infrastructure/persistence/economic-evaluation-schema'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EconomicEvaluationResult1 } from '@/application/enterprise/dtos/economic-evaluation'
const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
function document(): EconomicEvaluationResult1 {
  const manifest = {
    costLedgerRevisionId: randomUUID(),
    costLedgerHash: 'a'.repeat(64),
    boundaryRevisionId: randomUUID(),
    boundaryHash: 'b'.repeat(64),
    outcomeDatasetRevisionId: randomUUID(),
    outcomeDatasetHash: 'c'.repeat(64),
    definitionRevisionId: randomUUID(),
    definitionHash: 'd'.repeat(64),
    valueRevisions: [{ id: randomUUID(), payloadHash: 'e'.repeat(64) }],
    investmentAssumption: '10',
  }
  const body = {
    format: 'ai-cost-dashboard/economic-evaluation' as const,
    version: 1 as const,
    engineVersion: 'enterprise-economic-1.0.0' as const,
    policyVersion: 'scope-value-1' as const,
    organizationId: randomUUID(),
    dataMode: 'demo' as const,
    serviceId: randomUUID(),
    period: { start: '2026-01-01T00:00:00Z', end: '2026-02-01T00:00:00Z', timeZone: 'UTC' },
    currency: 'KRW',
    syntheticDependency: true,
    inputHash: hash(manifest),
    manifest,
    cost: {
      status: 'calculated' as const,
      amount: '5',
      knownPartial: null,
      reasonCode: null,
      missingFields: [],
    },
    outcome: { status: 'calculated' as const, value: '1', reasonCode: null },
    value: {
      status: 'calculated' as const,
      netBenefit: '5',
      reasonCode: null,
      basis: 'assumed' as const,
    },
    roi: {
      status: 'calculated' as const,
      ratio: '0.5',
      basis: 'investment_assumption' as const,
      reasonCode: null,
    },
    restrictionCodes: ['ROI_INVESTMENT_ASSUMPTION'],
  }
  return { ...body, resultHash: hash(body) }
}
describe('Economic1 엄격 reader', () => {
  it('고정 manifest/결과 hash와 엔진·정책을 왕복한다', () => {
    const d = document()
    expect(parseEconomicEvaluationResult1(d)).toEqual(d)
  })
  it('엔진 fallback·알 수 없는 필드·변조된 값·manifest를 거부한다', () => {
    for (const d of [
      { ...document(), engineVersion: '1.3.0' },
      { ...document(), arbitrary: true },
      { ...document(), inputHash: '0'.repeat(64) },
      {
        ...document(),
        value: { status: 'calculated', netBenefit: '999', reasonCode: null, basis: 'assumed' },
      },
    ])
      expect(() => parseEconomicEvaluationResult1(d)).toThrow()
  })
  it('미산정을 0으로 채운 결과를 재해시해도 거부한다', () => {
    const { resultHash: _hash, ...body } = document()
    void _hash
    const wrong = {
      ...body,
      cost: {
        status: 'unknown' as const,
        amount: '0',
        knownPartial: '2',
        reasonCode: 'PARTIAL',
        missingFields: ['labor'],
      },
    }
    expect(() => parseEconomicEvaluationResult1({ ...wrong, resultHash: hash(wrong) })).toThrow()
  })
})
