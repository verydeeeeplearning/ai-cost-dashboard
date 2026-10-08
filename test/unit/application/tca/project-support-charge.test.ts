import {
  serializeSupportChargeCalculation,
  parseSupportChargeCalculation,
  parseSupportChargePolicyRevision,
} from '@/infrastructure/persistence/support-charge-revision-schema'
import { describe, expect, it } from 'vitest'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { projectSupportCharge } from '@/application/tca/project-support-charge'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  computeTcaRevisionHash,
  costLineRevisionSchema,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { fixture, id } from '../../domain/tca/ledger-fixture'
import type { SupportChargePolicyRevision } from '@/domain/tca/support-charge-revision'
const hasher = new Sha256Hasher()
async function sample() {
  const f = fixture()
  const boundary = { ...f.boundary, payloadHash: computeTcaRevisionHash(f.boundary) }
  const lines = f.ledger.lines.map((line) => ({
    ...line,
    payloadHash: computeTcaRevisionHash(line),
  }))
  const raw = { ...f.ledger, lines }
  const ledger = { ...raw, payloadHash: computeTcaRevisionHash(raw) }
  const value: SupportChargePolicyRevision = {
    organizationId: boundary.organizationId,
    dataMode: 'demo',
    id: id(800),
    entityId: id(801),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdBy: id(2),
    createdAt: '2026-10-08T00:00:00Z',
    boundaryRevisionId: boundary.id,
    name: '합성 지원 요율',
    policy: {
      version: 1,
      currency: 'KRW',
      rateBasis: 'declared_assumption',
      kind: 'rate',
      rate: '0.1',
      minimumAmount: null,
      maximumAmount: null,
    },
    evidence: [],
    assumptions: ['합성 지원료; 실제 계약 아님'],
  }
  const policy = { ...value, payloadHash: await enterpriseRevisionHash(value, hasher) }
  return {
    boundary,
    ledger,
    policy,
    baseLineRevisionIds: [lines[8]!.id],
    dependencies: [],
    metadata: {
      calculationId: id(900),
      lineId: id(901),
      entityId: id(902),
      economicEventId: id(903),
      createdBy: id(2),
      createdAt: '2026-10-08T00:00:00Z',
      cashDate: boundary.period.start,
    },
  }
}
describe('고정 원장의 인식 금액을 지원료 모수로 소비', () => {
  it('연간2400만을 월200만으로 인식한 뒤10%20만을 고정하며 원래 원장을 변경하지 않는다', async () => {
    const s = await sample()
    const before = JSON.stringify(s.ledger)
    const result = await projectSupportCharge(s, hasher)
    expect(result.line.originalAmount).toMatchObject({ status: 'calculated' })
    if (result.line.originalAmount.status !== 'calculated') throw new Error('calculated fixture')
    expect(result.line.originalAmount.value.amount.toString()).toBe('200000')
    expect(result.calculation.result.base).toMatchObject({ status: 'calculated' })
    expect(result.line.quantity).toBeNull()
    expect(result.line.rate).toBeNull()
    expect(result.calculation.baseLines).toEqual([
      { id: s.ledger.lines[8]!.id, hash: s.ledger.lines[8]!.payloadHash },
    ])
    expect(parseSupportChargePolicyRevision(s.policy)).toEqual(s.policy)
    expect(
      parseSupportChargeCalculation(serializeSupportChargeCalculation(result.calculation)),
    ).toEqual(result.calculation)
    expect(result.line.payloadHash).toBe(computeTcaRevisionHash(result.line))
    expect(result.calculation.sourceLedger).toEqual({ id: s.ledger.id, hash: s.ledger.payloadHash })
    expect(result.calculation.policy).toEqual({ id: s.policy.id, hash: s.policy.payloadHash })
    expect(costLineRevisionSchema.parse(toTcaRevisionPayload(result.line)).payloadHash).toBe(
      result.line.payloadHash,
    )
    expect(JSON.stringify(s.ledger)).toBe(before)
  })
  it('정액에는 모수를 자동 채우지 않고 최소료·해시·지원 태그를 새 비용 행에 고정한다', async () => {
    const s = await sample()
    const raw = {
      ...s.policy,
      policy: {
        ...s.policy.policy,
        kind: 'fixed' as const,
        amount: '500000',
        minimumAmount: null,
        maximumAmount: null,
      },
    }
    const { rate: _rate, ...fixed } = raw.policy as typeof raw.policy & { rate: string }
    void _rate
    const policy = { ...raw, policy: fixed }
    policy.payloadHash = await enterpriseRevisionHash(policy, hasher)
    const result = await projectSupportCharge({ ...s, policy, baseLineRevisionIds: [] }, hasher)
    expect(result.calculation.baseLines).toEqual([])
    expect(result.line.tags).toEqual(['support-charge/1:' + s.metadata.calculationId])
    expect(result.calculation.outputLine).toEqual({
      id: result.line.id,
      hash: result.line.payloadHash,
    })
    expect(result.line.provenance.syntheticDependency).toBe(true)
  })
  it('타조직·경계·정책 통화·자기일치 전 변경된 고정 입력을 거부한다', async () => {
    const s = await sample()
    await expect(
      projectSupportCharge({ ...s, policy: { ...s.policy, organizationId: id(999) } }, hasher),
    ).rejects.toThrow()
    await expect(
      projectSupportCharge({ ...s, policy: { ...s.policy, boundaryRevisionId: id(999) } }, hasher),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(
      projectSupportCharge(
        { ...s, policy: { ...s.policy, policy: { ...s.policy.policy, currency: 'USD' } } },
        hasher,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(
      projectSupportCharge({ ...s, policy: { ...s.policy, name: '손상' } }, hasher),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('근거 없는 공시·계약 정책과 메타데이터 없는 지원료 의존 행을 가정으로 숨기지 않는다', async () => {
    const s = await sample()
    await expect(
      projectSupportCharge(
        { ...s, policy: { ...s.policy, policy: { ...s.policy.policy, rateBasis: 'contract' } } },
        hasher,
      ),
    ).rejects.toThrow()
    const line = { ...s.ledger.lines[0]!, tags: ['support-charge/1:' + id(910)] }
    line.payloadHash = computeTcaRevisionHash(line)
    const raw = { ...s.ledger, lines: [line, ...s.ledger.lines.slice(1)] }
    raw.payloadHash = computeTcaRevisionHash(raw)
    await expect(projectSupportCharge({ ...s, ledger: raw }, hasher)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
  it('계산 기록의 자기일치 hash만 맞춘 결과 금액 위조가 비용 행과 다르면 거부한다', async () => {
    const s = await sample()
    const first = await projectSupportCharge(s, hasher)
    const tampered = {
      ...first.calculation,
      result: {
        ...first.calculation.result,
        cost: calculatedCost(Money.of(Decimal.parse('999999'), 'KRW')),
      },
    }
    tampered.payloadHash = await enterpriseRevisionHash(tampered, hasher)
    const raw = { ...s.ledger, lines: [...s.ledger.lines, first.line] }
    raw.payloadHash = computeTcaRevisionHash(raw)
    await expect(
      projectSupportCharge(
        {
          ...s,
          ledger: raw,
          dependencies: [tampered],
          metadata: {
            ...s.metadata,
            calculationId: id(920),
            lineId: id(921),
            entityId: id(922),
            economicEventId: id(923),
          },
        },
        hasher,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
