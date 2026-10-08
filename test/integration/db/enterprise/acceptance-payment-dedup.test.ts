import { describe, expect, it } from 'vitest'
import {
  EnterpriseInvestments,
  type ContractFields,
} from '@/application/enterprise/use-cases/investments'
import { summarizeBudgetCommitments } from '@/domain/enterprise/budget-commitment-link'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { createPaymentFollowupFixture } from '../../../support/enterprise-acceptance/payment-followup-fixture'
import { recordFollowup } from '../../../support/enterprise-acceptance/followup-evidence'

/** 기대 금액은 저장 기준선 입력을 정수 스케일로 더하며 제품 summary로부터 만들지 않는다. */
const scale = 10n ** 12n
const scaled = (value: string) => {
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > 12) throw new Error('고정 입력 precision')
  return BigInt(whole!) * scale + BigInt(fraction.padEnd(12, '0'))
}
const text = (value: bigint) => {
  const fraction = (value % scale).toString().padStart(12, '0').replace(/0+$/, '')
  return (value / scale).toString() + (fraction ? '.' + fraction : '')
}
describe('V4 후속: 동일 지급 원천의 배정·개정 중복', () => {
  it('[EE-SYS-08] 재전송과 계약 개정은 한 번만 집계하고 다른 배정 및 변경 금액은 거부한다', async () => {
    const { f, authorizationId, allocations, baselines } = await createPaymentFollowupFixture()
    try {
      const usecase = new EnterpriseInvestments(f.dependencies)
      const evidence = {
        scope: 'public' as const,
        dataType: 'synthetic_fixture' as const,
        revisionId: 'synthetic-paid-v1',
        applicabilityRevisionId: 'demo-cash-policy-v1',
      }
      const fields: ContractFields = {
        name: '합성 지급 원천',
        counterparty: '합성 공급자',
        status: 'hypothesis',
        currency: 'USD',
        effectivePeriod: f.period,
        executedAt: null,
        publicPriceReleaseId: null,
        renewalNoticeAt: null,
        renewalNoticeTimeZone: null,
        termination: 'unknown',
        recognitionPolicyRevisionId: null,
        evidence: [evidence],
        paymentEvents: [
          {
            id: 'synthetic-paid',
            at: f.period.start,
            amount: Money.of(Decimal.parse('-25'), 'USD'),
            kind: 'payment',
            paymentStatus: 'paid',
            confidence: 'hypothesis',
            evidence: [evidence],
          },
        ],
      }
      const first = await usecase.reviseContract(f.context, { scope: f.scope, fields })
      const append = (allocationId: string, contractRevisionId: string) =>
        f.dependencies.unitOfWork.writeSnapshot((tx) =>
          tx.budgetLinks.appendAllocationPayment(f.scope, {
            allocationId,
            contractRevisionId,
            cashEventId: 'synthetic-paid',
          }),
        )
      await append(allocations[0]!.allocationId, first.revision.id)
      await append(allocations[0]!.allocationId, first.revision.id)
      const second = await usecase.reviseContract(f.context, {
        scope: f.scope,
        entityId: first.identity.id,
        expectedRevisionId: first.revision.id,
        expectedGeneration: 1,
        fields,
      })
      await append(allocations[0]!.allocationId, second.revision.id)
      const refs = async () =>
        (
          await f.database.client.query(
            'select allocation_id,contract_revision_id,cash_event_id from enterprise_allocation_cash_refs order by allocation_id',
          )
        ).rows
      const beforeRefs = await refs()
      expect(beforeRefs).toHaveLength(1)
      await expect(append(allocations[1]!.allocationId, second.revision.id)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      })
      expect(await refs()).toEqual(beforeRefs)
      const changed = await usecase.reviseContract(f.context, {
        scope: f.scope,
        entityId: first.identity.id,
        expectedRevisionId: second.revision.id,
        expectedGeneration: 2,
        fields: {
          ...fields,
          paymentEvents: [
            { ...fields.paymentEvents[0]!, amount: Money.of(Decimal.parse('-26'), 'USD') },
          ],
        },
      })
      await expect(append(allocations[0]!.allocationId, changed.revision.id)).rejects.toMatchObject(
        { code: 'VALIDATION_FAILED' },
      )
      expect(await refs()).toEqual(beforeRefs)
      const stored = await f.dependencies.unitOfWork.readSnapshot(async (tx) => ({
        authorization: await tx.portfolios.getAuthorization(f.scope, authorizationId),
        links: await tx.budgetLinks.listAuthorizationLinks(f.scope, authorizationId),
        payments: await tx.budgetLinks.listAllocationPayments(f.scope, authorizationId),
      }))
      expect(stored.payments).toHaveLength(1)
      expect(stored.payments[0]!.event.originRevision.revisionId).toBe(first.revision.id)
      expect(stored.payments[0]!.event.confidence).toBe('hypothesis')
      if (stored.authorization === null) throw new Error('합성 승인 필요')
      const summary = summarizeBudgetCommitments(
        stored.authorization,
        stored.links,
        stored.payments,
      )
      const used = allocations.reduce((total, row) => total + scaled(row.amount), 0n),
        remaining = scaled('1000000000') - used
      expect(summary.limitUsed.amount.toString()).toBe(text(used))
      expect(summary.remaining.amount.toString()).toBe(text(remaining))
      expect(summary.cashPaid.amount.toString()).toBe('25')
      const afterBaselines = (
        await f.database.client.query(
          'select id,status,snapshot::text from budget_baselines order by id',
        )
      ).rows
      expect(afterBaselines).toEqual(baselines)
      await recordFollowup('payment-source-dedup', {
        criterion: 'EE-SYS-08',
        dataMode: 'demo',
        syntheticDependency: true,
        customerPayment: false,
        actualAdapters: [
          'HTTP portfolio select/authorize/reserve/link',
          'Drizzle UoW contract revision/payment append/read',
          'PGlite persisted refs',
        ],
        allocationInputs: allocations,
        contractRevisions: [first.revision.id, second.revision.id, changed.revision.id],
        refs: beforeRefs,
        payments: stored.payments.map((row) => ({
          allocationId: row.allocationId,
          amount: row.event.amount.amount.toString(),
          confidence: row.event.confidence,
          originRevision: row.event.originRevision,
        })),
        expected: {
          limitUsed: text(used),
          remaining: text(remaining),
          cashPaid: '25',
          refCount: 1,
        },
        actual: {
          limitUsed: summary.limitUsed.amount.toString(),
          remaining: summary.remaining.amount.toString(),
          cashPaid: summary.cashPaid.amount.toString(),
          refCount: beforeRefs.length,
        },
        outcomes: {
          sameAllocationReplay: 'no-op',
          sameEventNewRevision: 'no-op',
          otherAllocation: 'VALIDATION_FAILED',
          changedAmount: 'VALIDATION_FAILED',
        },
        baselinesBefore: baselines,
        baselinesAfter: afterBaselines,
      })
    } finally {
      await f.database.close()
    }
  }, 90_000)
})
