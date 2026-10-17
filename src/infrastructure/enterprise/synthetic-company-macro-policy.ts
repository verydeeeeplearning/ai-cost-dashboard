import 'server-only'
import type {
  EnterpriseScope,
  EnterprisePeriod,
  EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import type { InvestmentCashFlowInput } from '@/domain/enterprise/investment-cash-flow'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'

export interface SyntheticCompanyMacroCashPin extends EnterpriseScope {
  readonly caseId: string
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly alternativeRevisionId: string
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly evidence: EnterpriseEvidenceRef
}
/** 회사의 명시 합성 재무 계획입니다. 원가·임금·거시 통계에서 현금이나 수요를 역산하지 않습니다. */
export function syntheticCompanyMacroCashFlow(
  pin: SyntheticCompanyMacroCashPin,
): InvestmentCashFlowInput | null {
  const start = new Date(pin.period.start),
    end = new Date(pin.period.end)
  if (
    pin.dataMode !== 'demo' ||
    start.getUTCDate() !== 1 ||
    start.getUTCHours() !== 0 ||
    start.getUTCMinutes() !== 0 ||
    start.getUTCSeconds() !== 0 ||
    start.getUTCMilliseconds() !== 0 ||
    end.getTime() !== Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)
  )
    return null
  const declared =
    pin.currency === 'KRW'
      ? { initial: '1000000', net: '1100000' }
      : pin.currency === 'USD'
        ? { initial: '1000', net: '1100' }
        : null
  if (!declared) return null
  const scope = { organizationId: pin.organizationId, dataMode: pin.dataMode },
    originRevision = { entityId: pin.caseId, revisionId: pin.caseRevisionId }
  return {
    ...scope,
    currency: pin.currency,
    reviewPeriod: pin.period,
    baselineRevision: originRevision,
    cashBasis: 'nominal',
    rateBasis: 'nominal',
    operatingCostsIncluded: true,
    policy: {
      kind: 'dated_effective_annual',
      version: 1,
      rate: null,
      allowNegativeRate: false,
      originDate: start.toISOString().slice(0, 10),
      dayCount: 'actual_365_fixed',
      timeZone: 'UTC',
    },
    flows: [
      {
        ...scope,
        id: 'synthetic-financial-plan-1:initial',
        at: start.toISOString(),
        amount: Money.of(
          Decimal.parse(declared.initial).times(Decimal.fromInteger(-1)),
          pin.currency,
        ),
        kind: 'payment',
        paymentStatus: 'due',
        confidence: 'hypothesis',
        originRevision,
        evidence: [pin.evidence],
      },
      {
        ...scope,
        id: 'synthetic-financial-plan-1:operating-net',
        at: new Date(end.getTime() - 86400000).toISOString(),
        amount: Money.of(Decimal.parse(declared.net), pin.currency),
        kind: 'operating_net',
        paymentStatus: 'due',
        confidence: 'hypothesis',
        originRevision,
        evidence: [pin.evidence],
      },
    ],
  }
}
