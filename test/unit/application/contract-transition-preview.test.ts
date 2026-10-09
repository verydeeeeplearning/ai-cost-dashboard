import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { EnterpriseInvestmentComparisons } from '@/application/enterprise/use-cases/investment-comparisons'
import type { ContractTransitionRecognitionReader } from '@/application/enterprise/ports/contract-transition-recognition-reader'
import type { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import type { EnterpriseInvestmentPlans } from '@/application/enterprise/use-cases/investment-plans'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  timelineFixture,
  transitionId,
  transitionScope,
} from '../../support/contract-transition-fixture'
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function fixture() {
  const f = timelineFixture(),
    unique = [f.keep[0]!, f.change[1]!]
  for (const item of unique)
    item.recognition = {
      ...item.recognition!,
      payloadHash: await enterpriseRevisionHash(item.recognition!, hasher),
    }
  const reads: string[] = [],
    fail = { rights: false },
    investments = {
      read: async (_c: unknown, value: { entityId: string; revisionId: string }) => {
        if (fail.rights) throw new PlatformError('FORBIDDEN')
        reads.push(value.revisionId)
        const packet = unique.find(
          (item) =>
            item.contract.id === value.revisionId && item.contract.entityId === value.entityId,
        )
        if (!packet) throw new PlatformError('NOT_FOUND')
        return { revision: packet.contract }
      },
    } as unknown as EnterpriseInvestments
  const comparisons = new EnterpriseInvestmentComparisons({
    hasher,
    investments,
    plans: {} as EnterpriseInvestmentPlans,
    unitOfWork: {} as EnterpriseUnitOfWork,
  })
  const reader: ContractTransitionRecognitionReader = {
    readFixed: async (_c, _s, contractId, policyId) =>
      unique.find((item) => item.contract.id === contractId && item.recognition?.id === policyId)
        ?.recognition ?? null,
  }
  const input = {
    scope: transitionScope,
    currency: f.currency,
    period: f.period,
    asOf: f.asOf,
    keep: f.keep.map((item) => ({
      entityId: item.contract.entityId,
      revisionId: item.contract.id,
    })),
    change: f.change.map((item) => ({
      entityId: item.contract.entityId,
      revisionId: item.contract.id,
    })),
  }
  const context = {
    actor: { kind: 'anonymous' as const },
    requestId: transitionId(3),
    now: new Date('2026-10-09T00:00:00Z'),
  }
  return { f, unique, reads, fail, comparisons, reader, input, context }
}
describe('같은 고정 입력 계약 전환 server preview', () => {
  it('asOf와 고정 인식 정책을 네 지표·동일 fingerprint에 적용한다', async () => {
    const f = await fixture(),
      prior = JSON.stringify(f.unique)
    const a = await f.comparisons.contractTransition(f.context, f.input, f.reader),
      again = await f.comparisons.contractTransition(f.context, f.input, f.reader),
      b = await f.comparisons.contractTransition(
        f.context,
        { ...f.input, asOf: '2026-02-01T00:00:00Z' },
        f.reader,
      )
    expect(a.fingerprint).toBe(again.fingerprint)
    expect(b.fingerprint).not.toBe(a.fingerprint)
    expect(a.result.periodCost.status).toBe('calculated')
    expect(b.result.periodCost).toEqual({
      status: 'calculated',
      value: { amount: '3050000', currency: 'KRW' },
    })
    expect(a.result.cash.switchOutflow).toEqual({ amount: '6100000', currency: 'KRW' })
    expect(b.result.cash.switchOutflow).toEqual({ amount: '2100000', currency: 'KRW' })
    expect(b.result.overlap.hours).toBe('672')
    expect(b.result.changeObligations.hypothetical.amount).toBe('2100000')
    expect(a.persisted).toBe(false)
    expect(a.authorizationCreated).toBe(false)
    expect(JSON.stringify(f.unique)).toBe(prior)
  })
  it('미연결 정책은 unknown이며 known 입력 없이 0원을 채우지 않는다', async () => {
    const f = await fixture(),
      result = await f.comparisons.contractTransition(f.context, f.input)
    expect(result.result.periodCost.status).toBe('unknown')
    expect(
      result.result.periodCost.status === 'unknown' && result.result.periodCost.knownPartial,
    ).toBeUndefined()
  })
  it('정책 payload/hash 변조와 다른 고정 refs를 거부한다', async () => {
    const f = await fixture()
    const forged = { ...f.unique[0]!.recognition!, method: 'calendar_days' as const }
    await expect(
      f.comparisons.contractTransition(f.context, f.input, { readFixed: async () => forged }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('마지막 현재 권한 재확인에서 회수되면 미리보기 금액을 반환하지 않는다', async () => {
    const f = await fixture()
    let calls = 0
    f.reader.readFixed = async (_c, _s, contractId) => {
      calls++
      if (calls === 2) f.fail.rights = true
      return f.unique.find((item) => item.contract.id === contractId)?.recognition ?? null
    }
    await expect(
      f.comparisons.contractTransition(f.context, f.input, f.reader),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
