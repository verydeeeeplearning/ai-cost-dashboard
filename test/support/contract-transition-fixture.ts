import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { ContractTransitionRecognitionRevision } from '@/domain/enterprise/contract-transition-timeline'
export const transitionId = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`
export const transitionScope = { organizationId: transitionId(1), dataMode: 'demo' as const }
export const transitionMoney = (n: string) => Money.of(Decimal.parse(n), 'KRW')
export const transitionPeriod = {
  start: '2026-01-01T00:00:00Z',
  end: '2026-03-01T00:00:00Z',
  timeZone: 'UTC',
}
const meta = (id: number) => ({
  ...transitionScope,
  id: transitionId(id),
  entityId: transitionId(id + 100),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2025-12-01T00:00:00Z',
  createdBy: transitionId(2),
})
export function timelineFixture() {
  const evidence = [
    {
      scope: 'public' as const,
      dataType: 'synthetic_fixture' as const,
      revisionId: 'synthetic-contract-v1',
      applicabilityRevisionId: 'synthetic-contract-scope-v1',
    },
  ]
  const contract = (n: number): CommercialContractRevision => ({
    ...meta(n),
    name: '합성 계약',
    counterparty: '합성 공급자',
    status: 'hypothesis',
    currency: 'KRW',
    effectivePeriod: transitionPeriod,
    publicPriceReleaseId: null,
    executedAt: null,
    renewalNoticeAt: null,
    renewalNoticeTimeZone: null,
    termination: 'non_cancellable',
    recognitionPolicyRevisionId: transitionId(n + 10),
    paymentEvents: [
      {
        ...transitionScope,
        id: n === 10 ? 'old-paid' : 'new-paid',
        at: transitionPeriod.start,
        amount: transitionMoney('-2000000'),
        kind: 'payment',
        paymentStatus: 'paid',
        confidence: 'hypothesis',
        originRevision: { entityId: transitionId(n + 100), revisionId: transitionId(n) },
        evidence,
      },
      {
        ...transitionScope,
        id: n === 10 ? 'old-due' : 'new-due',
        at: '2026-02-01T00:00:00Z',
        amount: transitionMoney(n === 10 ? '-1000000' : '-1100000'),
        kind: 'payment',
        paymentStatus: 'due',
        confidence: 'hypothesis',
        originRevision: { entityId: transitionId(n + 100), revisionId: transitionId(n) },
        evidence,
      },
    ],
    evidence,
  })
  const keep = contract(10),
    change = contract(11)
  const packet = (c: CommercialContractRevision) => ({
    contract: c,
    recognition: {
      ...meta(c.id === keep.id ? 20 : 21),
      contractRevision: { entityId: c.entityId, revisionId: c.id },
      method: 'equal_months' as const,
      provenance: { sourceKind: 'synthetic_fixture' as const, syntheticDependency: true },
      lines: c.paymentEvents.map((e) => ({
        cashEventId: e.id,
        servicePeriod: transitionPeriod,
        inclusion: 'included' as const,
        exclusionReason: null,
      })),
    } satisfies ContractTransitionRecognitionRevision,
  })
  return {
    ...transitionScope,
    currency: 'KRW',
    period: transitionPeriod,
    asOf: transitionPeriod.start,
    keep: [packet(keep)],
    change: [packet(keep), packet(change)],
  }
}
