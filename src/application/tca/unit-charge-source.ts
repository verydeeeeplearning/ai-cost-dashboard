import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import { calculateChargeAmount, type ChargeAmountInput } from '@/domain/tca/charge-units'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { ChargeConversionFact } from '@/domain/tca/unit-charge-line'
import type { CostLedgerRepository } from './ports/cost-ledger-repository'
import type { TcaAssumptionLineFields } from './ledger-fields'
import type { TcaProjectedPublicRateLine } from './public-price-source'

export interface TcaUnitChargeFields extends Omit<
  TcaAssumptionLineFields,
  'originalAmount' | 'quantity' | 'rate' | 'rateUnitQuantity' | 'fx'
> {
  readonly charge: Omit<ChargeAmountInput, 'unitConversion' | 'fxConversion'> & {
    readonly unitConversion: EnterpriseEvidenceRef | null
    readonly fxConversion: EnterpriseEvidenceRef | null
  }
}
/** 명령은 고정 원문을 서버에서 읽고 Money 계산을 한 뒤 결과만 새 불변 개정에 넣는다. */
export async function projectUnitChargeLine(
  reader: Pick<CostLedgerRepository, 'readChargeConversion'>,
  boundary: CostBoundaryRevision,
  fields: TcaUnitChargeFields,
): Promise<TcaProjectedPublicRateLine> {
  const { charge, ...base } = fields
  if (charge.currency !== null && charge.currency !== boundary.reportingCurrency)
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  const facts: ChargeConversionFact[] = []
  const input: ChargeAmountInput = { ...charge, unitConversion: null, fxConversion: null }
  const fixed = async (ref: EnterpriseEvidenceRef) => {
    if (!reader.readChargeConversion) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const result = await reader.readChargeConversion(boundary, ref, boundary.createdAt)
    facts.push(result.fact)
    return result
  }
  let unitConversion: ChargeAmountInput['unitConversion'] = null,
    fxConversion: ChargeAmountInput['fxConversion'] = null
  if (charge.unitConversion !== null) {
    const value = await fixed(charge.unitConversion),
      doc = value.fact.document
    if (doc.kind !== 'unit') throw new PlatformError('VALIDATION_FAILED')
    unitConversion = {
      fromUnit: doc.fromUnit,
      toUnit: doc.toUnit,
      factor: doc.factor,
      evidence: value.pin,
    }
  }
  if (charge.fxConversion !== null) {
    const value = await fixed(charge.fxConversion),
      doc = value.fact.document
    if (doc.kind !== 'fx') throw new PlatformError('VALIDATION_FAILED')
    fxConversion = {
      fromCurrency: doc.fromCurrency,
      toCurrency: doc.toCurrency,
      factor: doc.factor,
      evidence: value.pin,
    }
  }
  const complete = { ...input, unitConversion, fxConversion },
    calculation = calculateChargeAmount(complete)
  const evidence = [...base.evidence]
  for (const fact of facts)
    if (
      !evidence.some(
        (r) =>
          r.revisionId === fact.evidence.revisionId &&
          r.applicabilityRevisionId === fact.evidence.applicabilityRevisionId,
      )
    )
      evidence.push(fact.evidence)
  return {
    ...base,
    evidence,
    originalAmount: calculation.cost,
    quantity: null,
    rate: null,
    rateUnitQuantity: null,
    fx: null,
    origin: 'manual_assumption',
    evidenceLevel: 'assumed',
    provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
    unitCharge: {
      format: 'ai-cost-dashboard/unit-charge',
      version: 1,
      input: complete,
      calculation,
      conversionFacts: facts,
    },
  }
}
