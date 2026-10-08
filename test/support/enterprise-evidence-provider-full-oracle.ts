import { randomUUID } from 'node:crypto'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { gpuPriceCatalogSchema } from '@/infrastructure/reference-data/gpu-price-catalog-schema'
import prices from '@/infrastructure/reference-data/gpu-prices/2026-10.json'
import { Decimal } from '@/domain/value-objects/decimal'
import { createInvestmentFixture } from './enterprise-investments'
import { caseRevision, makeAlternative } from '../unit/domain/enterprise/decision-fixtures'
import {
  computeAlternativeRevisionHash,
  computeDecisionCaseRevisionHash,
} from '@/infrastructure/persistence/decision-case-schema'

/** actual fixed public file is read unchanged. Workload/quotes are explicit synthetic scenarios. */
export const FIXED_PROVIDER_ENTRIES = gpuPriceCatalogSchema
  .parse(prices)
  .entries.filter((entry) =>
    [
      'aws-h100-on-demand',
      'aws-h100-on-demand-asia',
      'microsoft-azure-h100-on-demand-asia',
    ].includes(entry.id),
  )
export const SYNTHETIC_CALCULATOR_DEFAULT = {
  fixtureId: 'synthetic-calculator-default-v1',
  sourceLocation: 'document:synthetic-calculator-default-v1',
  cost: '99440',
  sourceKind: 'synthetic_fixture' as const,
  syntheticDependency: true,
  disclaimer: '합성 calculator 예시이며 실견적·체결 계약·공개 원문 수입이 아닙니다.',
}
export function providerSupportCase(supportPlans: readonly [string, string]) {
  const alternatives = [6, 8].map((id, index) => {
    const value = {
      ...makeAlternative(id, index === 0 ? '99440000' : '124972000'),
      changeType: 'managed' as const,
      assumptions: [
        { field: 'source', statement: '합성 공급자 견적 시나리오; 실고객 자료 아님' },
        { field: 'supportPlan', statement: supportPlans[index]! },
        {
          field: 'includedServiceIds',
          statement: 'GPU,storage,' + supportPlans[index],
        },
      ],
    }
    return { ...value, payloadHash: computeAlternativeRevisionHash(value) }
  })
  const input = { ...caseRevision, decisionType: 'provider' as const }
  return {
    caseRevision: { ...input, payloadHash: computeDecisionCaseRevisionHash(input) },
    alternatives,
  }
}
export async function createProviderFullOracleFixture() {
  const f = await createInvestmentFixture('USD', 'customer')
  const decisions = new EnterpriseDecisions(f.dependencies)
  const investments = new EnterpriseInvestments(f.dependencies)
  const target = {
    type: 'service' as const,
    serviceId: f.service.service.id,
    serviceRevisionId: f.service.revision.id,
  }
  const fields: DecisionCaseFieldsDto = {
    name: '합성 공급 상품 비교',
    purpose: 'P01~P06 고정 공개자료와 합성 입력의 독립 검증',
    decisionType: 'provider',
    ownerRole: '합성 검토 책임자',
    targets: [target],
    period: f.period,
    currency: 'USD',
    costBasis: 'period_cost',
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
    deadline: null,
    reviewPolicyRevisionId: null,
    constraints: [],
    baselineKey: FIXED_PROVIDER_ENTRIES[0]!.id,
    candidates: FIXED_PROVIDER_ENTRIES.map((entry) => ({
      key: entry.id,
      name: entry.provider + ' ' + entry.product,
      changeType: 'managed',
      period: f.period,
      costCoverage: 'direct_only',
      missingCostFields: ['supportScope', 'operatingCost'],
      qualityRatio: null,
      outcome: { status: 'unknown', reasonCode: 'CUSTOMER_OUTCOME_UNCONFIRMED' },
      components: [
        {
          target,
          execution: null,
          period: f.period,
          humanMinutes: null,
          costLines: [
            {
              economicEventKey: entry.id,
              sourceLineKey: entry.id,
              recognitionBasis: 'period_cost',
              period: f.period,
              inclusion: 'included',
              exclusionReason: null,
              includedInEconomicEventKey: null,
              cost: {
                status: 'calculated',
                value: {
                  amount: Decimal.parse(entry.hourlyPerGpu)
                    .times(Decimal.parse('46720'))
                    .toString(),
                  currency: 'USD',
                },
              },
            },
          ],
        },
      ],
      assumptions: [
        { field: 'providerId', statement: entry.provider },
        { field: 'region', statement: entry.region ?? 'unknown' },
        { field: 'sku', statement: entry.product },
        { field: 'publicPriceEntryId', statement: entry.id },
        { field: 'gpuHours', statement: '46720 합성 GPU-hour; 고객 사용량 아님' },
      ],
      evidence: [
        {
          scope: 'public',
          dataType: 'official_price',
          revisionId: prices.catalogId,
          applicabilityRevisionId: 'manual-fixed-catalog-reference',
        },
      ],
    })),
  }
  async function create() {
    return decisions.create(f.context, { scope: f.scope, fields, logicalCommandId: randomUUID() })
  }
  const contractFields = {
    name: '합성 calculator 기본값',
    counterparty: '합성 calculator 예시 제공자',
    currency: 'USD',
    effectivePeriod: f.period,
    publicPriceReleaseId: null,
    executedAt: null,
    renewalNoticeAt: null,
    renewalNoticeTimeZone: null,
    termination: 'unknown' as const,
    recognitionPolicyRevisionId: null,
    paymentEvents: [],
    evidence: [
      {
        scope: 'public' as const,
        dataType: 'synthetic_fixture' as const,
        revisionId: SYNTHETIC_CALCULATOR_DEFAULT.fixtureId,
        applicabilityRevisionId: 'synthetic-manual-reference-only',
      },
    ],
  }
  return { ...f, decisions, investments, fields, create, contractFields }
}
