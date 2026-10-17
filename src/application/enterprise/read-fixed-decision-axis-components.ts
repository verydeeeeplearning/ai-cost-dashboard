import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type {
  DecisionAxisComponentScope,
  DecisionGpuCapacityBasis,
} from '@/domain/enterprise/decision-multi-axis-sensitivity'
import type { FixedDecisionAxisPolicy } from './dtos/decision-sensitivity-axes'
import type { TcaEvaluationRepository } from '@/application/tca/ports/tca-evaluation-repository'
import type { CostLedgerRepository } from '@/application/tca/ports/cost-ledger-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { enterpriseCostFromDto } from './mappers/alternative'
export interface DecisionAxisSourceReadPorts {
  readonly tcaEvaluations: Pick<TcaEvaluationRepository, 'getById'>
  readonly costLedgers: Pick<CostLedgerRepository, 'getBoundaryRevision' | 'getLedgerRevision'>
}
/** 원문 고정 검증입니다. 현재 권리 확인은 호출자의 read/process 경계에서 먼저 수행합니다. */
export async function readFixedDecisionAxisComponents(
  fixed: DecisionAnalysisModel,
  policy: FixedDecisionAxisPolicy,
  tx: DecisionAxisSourceReadPorts,
): Promise<DecisionAxisComponentScope> {
  const selection = { organizationId: fixed.organizationId, dataMode: fixed.dataMode }
  const quote = (id: string | null) => {
    const p = fixed.publicConversion.prices.find((v) => v.id === id)
    return p?.currency === 'USD' ? { amount: p.originalRate, unitQuantity: p.unitQuantity } : null
  }
  const gpuCapacity: DecisionGpuCapacityBasis[] = []
  for (const declaration of policy.document.gpuCapacity) {
    const p = declaration.nativeTcaPin
    if (!p) continue
    const evaluation = await tx.tcaEvaluations.getById(selection, p.runId)
    if (
      !evaluation ||
      evaluation.document.fingerprint !== p.fingerprint ||
      evaluation.document.inputHash !== p.inputHash ||
      evaluation.document.resultHash !== p.resultHash ||
      (evaluation.document.engineArtifactHash ?? null) !== p.engineArtifactHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const boundary = await tx.costLedgers.getBoundaryRevision(
      selection,
      evaluation.document.inputManifest.boundaryRevisionId,
    )
    const ledger = await tx.costLedgers.getLedgerRevision(
      selection,
      evaluation.document.inputManifest.ledgerRevisionId,
    )
    if (
      !boundary ||
      !ledger ||
      boundary.payloadHash !== evaluation.document.inputManifest.boundaryHash ||
      ledger.payloadHash !== evaluation.document.inputManifest.ledgerHash ||
      ledger.boundaryRevisionId !== boundary.id ||
      boundary.target.type !== 'service' ||
      boundary.target.serviceId !== policy.document.serviceId ||
      !sameEnterprisePeriod(boundary.period, policy.document.period)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    // 직접비의 계산 범위가 명시적으로 일치할 때만 고정 TCA 금액을 채택합니다.
    const scopeCompatible =
      boundary.categoryScope.every(
        (v) =>
          ['compute', 'personnel', 'model_api'].includes(v.categoryId) ||
          v.status === 'not_applicable' ||
          v.status === 'excluded',
      ) &&
      sameEnterprisePeriod(boundary.period, declaration.period) &&
      boundary.reportingCurrency === fixed.policy.currency
    const included = ledger.lines.filter((l) =>
      evaluation.document.result.rows.some((r) => r.lineRevisionId === l.id && r.includedInTotal),
    )
    const direct = included.filter((l) =>
      ['compute', 'personnel', 'model_api'].includes(l.categoryId),
    )
    const knownRows = evaluation.document.result.rows.filter(
      (r) => direct.some((l) => l.id === r.lineRevisionId) && r.cost.status === 'calculated',
    )
    const knownPartial = knownRows.length
      ? knownRows.reduce((sum, row) => {
          const cost = enterpriseCostFromDto(row.cost)
          if (cost.status !== 'calculated') throw new PlatformError('INTEGRITY_VIOLATION')
          return sum.plus(cost.value)
        }, Money.zero(fixed.policy.currency))
      : undefined
    const knownPartialComponents = [
      ...new Set(
        direct
          .filter((l) => knownRows.some((r) => r.lineRevisionId === l.id))
          .map((l) => l.categoryId as 'compute' | 'personnel' | 'model_api'),
      ),
    ]
    const usd = direct.filter(
      (l) => l.originalAmount.status === 'calculated' && l.originalAmount.value.currency === 'USD',
    )
    const rates = [...new Set(usd.map((l) => l.fx?.rate))]
    const knownUsd =
      usd.length > 0 &&
      rates.length === 1 &&
      typeof rates[0] === 'string' &&
      usd.every(
        (l) =>
          l.fx?.fromCurrency === 'USD' &&
          l.fx.toCurrency === fixed.policy.currency &&
          l.chargeType === 'charge' &&
          l.inclusion === 'separate' &&
          sameEnterprisePeriod(l.servicePeriod, boundary.period),
      )
    const personnel = boundary.categoryScope.find((v) => v.categoryId === 'personnel')
    const laborRows = evaluation.document.result.rows.filter((r) =>
      included.some((l) => l.id === r.lineRevisionId && l.categoryId === 'personnel'),
    )
    const knownLabor =
      personnel?.status === 'included' &&
      laborRows.length > 0 &&
      laborRows.every((r) => r.cost.status === 'calculated') &&
      included.filter((l) => l.categoryId === 'personnel').every((l) => l.chargeType === 'charge')
    const laborCost = knownLabor
      ? laborRows.reduce(
          (sum, r) =>
            sum.plus(
              enterpriseCostFromDto(r.cost).status === 'calculated'
                ? Money.of(
                    Decimal.parse(
                      (
                        r.cost as {
                          status: 'calculated'
                          value: { amount: string; currency: string }
                        }
                      ).value.amount,
                    ),
                    fixed.policy.currency,
                  )
                : Money.of(Decimal.ZERO, fixed.policy.currency),
            ),
          Money.of(Decimal.ZERO, fixed.policy.currency),
        )
      : null
    gpuCapacity.push({
      alternativeId: declaration.alternativeRevisionId,
      period: declaration.period,
      unit: declaration.unit,
      instanceCount: declaration.instanceCount,
      availableHours: declaration.availableHours,
      throughputPerInstanceHour: declaration.throughputPerInstanceHour,
      sourcePin: { id: policy.evidenceRevisionId, payloadHash: policy.payloadHash },
      fixedCost: scopeCompatible
        ? enterpriseCostFromDto(evaluation.document.result.total)
        : unknownCost('GPU_COST_SCOPE_UNCONFIRMED', ['direct_cost_scope'], knownPartial),
      usdCost: knownUsd
        ? usd.reduce(
            (sum, l) =>
              sum.plus(
                l.originalAmount.status === 'calculated'
                  ? l.originalAmount.value
                  : Money.of(Decimal.ZERO, 'USD'),
              ),
            Money.of(Decimal.ZERO, 'USD'),
          )
        : null,
      usdFixedRate: knownUsd ? rates[0]! : null,
      usdComponentStatus: knownUsd
        ? 'known'
        : usd.length === 0 && !included.some((l) => l.originalAmount.status === 'unknown')
          ? 'not_applicable'
          : 'unknown',
      laborComponentStatus: knownLabor
        ? 'known'
        : personnel && ['excluded', 'not_applicable'].includes(personnel.status)
          ? 'not_applicable'
          : 'unknown',
      laborCost,
      costScopeCompatible: scopeCompatible,
      knownPartialComponents,
    })
  }
  const components: DecisionAxisComponentScope = {
    fixedUsdFxRate:
      fixed.publicConversion.quotedCurrency === 'USD' ? fixed.publicConversion.fixedRate : null,
    usdTokenComponents: fixed.selection.alternatives
      .map((a) => ({
        alternativeId: a.alternativeRevisionId,
        input: quote(a.inputPriceRevisionId),
        output: quote(a.outputPriceRevisionId),
      }))
      .filter((v) => v.input || v.output),
    gpuAlternativeIds: policy.document.gpuCapacity.map((v) => v.alternativeRevisionId),
    gpuCapacity,
  }
  return components
}
