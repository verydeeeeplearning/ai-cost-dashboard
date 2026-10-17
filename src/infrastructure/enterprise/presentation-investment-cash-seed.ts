import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { businessServiceSchema } from '@/infrastructure/persistence/business-service-schema'
import { capitalPlanRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-plan-schema'
import { investmentDigest } from '@/infrastructure/persistence/enterprise-investment-schema'
import { createEnterpriseInvestmentPlanRoutes } from '@/infrastructure/http/routes/enterprise-investment-plans-api'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import type { EnterpriseInvestmentApiDependencies } from '@/infrastructure/http/routes/enterprise-investments-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'

const money = z.strictObject({ amount: z.string(), currency: z.literal('KRW') })
const cost = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('calculated'), value: money }),
  z
    .object({
      status: z.literal('unknown'),
      reasonCode: z.string(),
      missingFields: z.array(z.string()),
    })
    .passthrough(),
])
const previewSchema = z
  .object({
    format: z.literal('ai-cost-dashboard/investment-cash-flow-preview'),
    version: z.literal(1),
    inputManifest: z.unknown(),
    inputHash: z.string(),
    resultHash: z.string(),
    fingerprint: z.string(),
    persisted: z.literal(false),
    authorizationCreated: z.literal(false),
    result: z.object({ npv: cost, cashTotal: money }).passthrough(),
  })
  .passthrough()

/** 임대 현금과 구매 현금을 각각 저장하고 기존 엔진으로 증분·할인을 계산합니다. */
export async function seedPresentationInvestmentCash(
  deps: EnterpriseInvestmentApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly service: PresentationSeedReceipt['services'][number]
    readonly portfolio: { readonly entityId: string; readonly revisionId: string }
  },
) {
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const organizationId = input.organizationId.toLowerCase()
  const period = {
    start: '2026-10-01T00:00:00+09:00',
    end: '2028-10-01T00:00:00+09:00',
    timeZone: 'Asia/Seoul',
  }
  const fixed = await seedPresentationAssumptionEvidence(evidenceDeps, {
    ...input,
    key: 'CS-F06:cash-inputs',
    title: '장기 임대·구매와 할인 조건',
    unit: 'KRW',
    population: 'U12:investment-comparison',
    boundary: JSON.stringify({
      period,
      baseline: { monthlyRent: '500000', annualPayment: '6000000', years: 2 },
      change: { purchasePrice: '10000000', lifeMonths: 24, residualValue: '0', operatingCost: '0' },
      discountPolicies: [
        { kind: 'periodic_discrete', rate: null },
        { kind: 'periodic_discrete', rate: '0.1' },
      ],
      basis: 'nominal',
      confidence: 'hypothesis',
      payment: 'due',
    }),
    target: {
      type: 'business_service',
      entityId: input.service.entityId,
      revisionId: input.service.revisionId,
    },
  })
  const routes = createEnterpriseInvestmentPlanRoutes(deps)
  const base = `/api/organizations/${organizationId}/enterprise`
  const capitals = []
  for (const kind of ['lease', 'purchase'] as const) {
    const value = z
      .object({
        identity: businessServiceSchema,
        revision: capitalPlanRevisionSchema,
        purchaseExecuted: z.literal(false),
        legalAccountingConfirmed: z.literal(false),
      })
      .parse(
        await commands.send(
          routes.capitalCreate,
          `${base}/capital-plans`,
          { organizationId },
          {
            dataMode: 'demo',
            fields: {
              name: kind === 'lease' ? '현행 임대 유지 조건' : '구축 자산 구매 조건',
              plan: {
                kind,
                startsAt: period.start,
                confidence: 'hypothesis',
                evidence: [fixed.ref],
                monthlyOperatingCost: { amount: '0', currency: 'KRW' },
                ...(kind === 'lease'
                  ? { monthlyRent: { amount: '500000', currency: 'KRW' } }
                  : {
                      purchasePrice: { amount: '10000000', currency: 'KRW' },
                      lifeMonths: 24,
                      residualValue: { amount: '0', currency: 'KRW' },
                    }),
              },
              period,
              recognitionMonths: 24,
              managementPolicy: 'straight_line_management',
              quotedSale: null,
              payments:
                kind === 'lease'
                  ? [2027, 2028].map((year, index) => ({
                      id: `lease-year-${index + 1}`,
                      at: `${year}-09-30T00:00:00+09:00`,
                      amount: { amount: '-6000000', currency: 'KRW' },
                      kind: 'payment',
                      paymentStatus: 'due',
                      confidence: 'hypothesis',
                      evidence: [fixed.ref],
                    }))
                  : [],
            },
          },
          'investment-cash-capital',
          `CS-F06:${kind}`,
        ),
      )
    if (
      value.revision.organizationId !== organizationId ||
      value.revision.dataMode !== 'demo' ||
      value.identity.id !== value.revision.entityId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    capitals.push(value)
  }
  const comparisons = createEnterpriseInvestmentComparisonRoutes(deps)
  const sources = capitals.map((row, index) => ({
    kind: 'capital',
    revision: { entityId: row.identity.id, revisionId: row.revision.id },
    scenario: index === 0 ? 'baseline' : 'change',
    periodIndices:
      index === 0
        ? { 'lease-year-1': 1, 'lease-year-2': 2 }
        : { [`${row.revision.id}:purchase`]: 0 },
  }))
  const preview = async (rate: string | null) => {
    const value = previewSchema.parse(
      await commands.send(
        comparisons.investmentCashFlowPreview,
        `${base}/investment-cash-flow-previews`,
        { organizationId },
        {
          dataMode: 'demo',
          currency: 'KRW',
          period,
          baselineRevision: input.portfolio,
          cashBasis: 'nominal',
          rateBasis: 'nominal',
          operatingCostsIncluded: true,
          policy: { kind: 'periodic_discrete', version: 1, rate, allowNegativeRate: false },
          sources,
        },
        'investment-cash-preview',
        rate === null ? 'CS-F06:missing-rate' : 'CS-F06:fixed-rate',
      ),
    )
    if (
      value.inputHash !== investmentDigest(value.inputManifest) ||
      value.resultHash !== investmentDigest(value.result) ||
      value.fingerprint !==
        investmentDigest({
          kind: 'investment-cash-flow-preview',
          inputHash: value.inputHash,
          resultHash: value.resultHash,
        })
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  return {
    capitals,
    requests: [null, '0.1'].map((rate) => ({
      dataMode: 'demo' as const,
      currency: 'KRW',
      period,
      baselineRevision: input.portfolio,
      cashBasis: 'nominal',
      rateBasis: 'nominal',
      operatingCostsIncluded: true,
      policy: { kind: 'periodic_discrete', version: 1, rate, allowNegativeRate: false },
      sources,
    })),
    evidence: fixed,
    withoutRate: await preview(null),
    withRate: await preview('0.1'),
  }
}
