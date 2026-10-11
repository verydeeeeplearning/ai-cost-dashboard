import { randomUUID } from 'node:crypto'
import { createWorkSignalFixture } from './decision-work-signal-store'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { ContractRecognitionPolicies } from '@/application/enterprise/use-cases/contract-recognition-policies'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type { ContractFields } from '@/application/enterprise/use-cases/investments'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'

export async function createDecisionReviewCashFixture() {
  const f = await createWorkSignalFixture('service')
  try {
    const deps = {
        ...f.deps,
        capabilities: enterpriseCapabilities({
          ...f.deps.capabilities,
          commercial_contracts: true,
          decision_evaluations: true,
          portfolios: true,
        }),
      },
      scope = f.bootstrap.scope,
      context = f.getContext()
    const period = { start: '2026-11-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
    const evidence = [
      {
        scope: 'public' as const,
        dataType: 'synthetic_fixture' as const,
        revisionId: 'dwi31-contract-cash-v1',
        applicabilityRevisionId: 'dwi31-contract-cash-scope-v1',
      },
    ]
    const investments = new EnterpriseInvestments(deps),
      contracts = []
    for (const [name, future] of [
      ['유지 합성 계약', '1000000'],
      ['전환 합성 계약', '1100000'],
    ] as const) {
      const fields: ContractFields = {
        name,
        counterparty: '합성 공급자',
        status: 'hypothesis',
        currency: 'KRW',
        effectivePeriod: { ...period, end: '2027-03-01T00:00:00Z' },
        publicPriceReleaseId: null,
        executedAt: null,
        renewalNoticeAt: null,
        renewalNoticeTimeZone: null,
        termination: 'non_cancellable',
        recognitionPolicyRevisionId: null,
        evidence,
        paymentEvents: [
          ['prepaid', '-2000000', period.start],
          ['future', '-' + future, '2026-12-01T00:00:00Z'],
        ].map(([id, amount, at]) => ({
          id: id!,
          at: at!,
          amount: Money.of(Decimal.parse(amount!), 'KRW'),
          kind: 'payment',
          paymentStatus: 'due',
          confidence: 'hypothesis',
          evidence,
        })),
      }
      const saved = await investments.reviseContract(context, { scope, fields })
      const recognized = await new ContractRecognitionPolicies({
        ...deps,
        currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.f.database.db),
      }).execute(context, {
        scope,
        contractId: saved.identity.id,
        expectedRevisionId: saved.revision.id,
        expectedGeneration: saved.identity.generation,
        fields: {
          method: 'equal_months',
          lines: saved.revision.paymentEvents.map((event) => ({
            cashEventId: event.id,
            servicePeriod: { ...period, end: '2027-03-01T00:00:00Z' },
            inclusion: 'included',
            exclusionReason: null,
          })),
        },
      })
      contracts.push(recognized.revision)
    }
    const targets = contracts.map((contract) => ({
      type: 'contract' as const,
      contractId: contract.entityId,
      contractRevisionId: contract.id,
    }))
    const decisions = new EnterpriseDecisions(deps),
      decisionCase = await decisions.create(context, {
        scope,
        logicalCommandId: randomUUID(),
        fields: {
          name: '고정 선납 현금 검토',
          purpose: '지급·기간 원가·의무를 분리합니다',
          decisionType: 'contract',
          ownerRole: 'admin',
          targets,
          period,
          currency: 'KRW',
          costBasis: 'cash',
          outcomeDefinitionRevisionId: null,
          requirementRevisionId: null,
          costBoundaryRevisionId: null,
          deadline: null,
          reviewPolicyRevisionId: null,
          constraints: [],
          baselineKey: 'keep',
          candidates: ['keep', 'change'].map((key) => ({
            key,
            name: key === 'keep' ? '기존 계약 유지' : '중복 운영 뒤 전환',
            changeType: key === 'keep' ? ('status_quo' as const) : ('hybrid' as const),
            period,
            costCoverage: 'unknown' as const,
            missingCostFields: ['full_tca'],
            qualityRatio: null,
            outcome: { status: 'unknown' as const, reasonCode: 'OUTCOME_UNCONFIRMED' },
            components: (key === 'keep' ? targets.slice(0, 1) : targets).map((target) => ({
              target,
              execution: null,
              period,
              humanMinutes: null,
              costLines: [],
            })),
            assumptions: [],
            evidence,
            syntheticDependency: true,
          })),
        },
      })
    const preview = await decisions.preview(context, {
      scope,
      caseId: decisionCase.decisionCase.id,
      expectedCaseRevisionId: decisionCase.revision.id,
    })
    const evaluation = await decisions.freeze(context, {
      scope,
      caseId: decisionCase.decisionCase.id,
      expectedCaseRevisionId: decisionCase.revision.id,
      previewFingerprint: preview.document.fingerprint,
      logicalCommandId: randomUUID(),
    })
    return {
      ...f,
      deps,
      reviewCase: decisionCase,
      reviewEvaluation: evaluation,
      cashContracts: contracts,
    }
  } catch (error) {
    await f.close()
    throw error
  }
}
