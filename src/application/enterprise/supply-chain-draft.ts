import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertWorkloadHash } from '@/domain/enterprise/workload-result-binding'
import type { SupplyChainDraftCanonicalInput } from '@/domain/enterprise/supply-chain-draft'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import { enterpriseCostFromDto, enterpriseCostToDto, alternativeToDto } from './mappers/alternative'
import {
  createSupplyChainComparison,
  type SupplyChainComparisonInput,
} from './supply-chain-comparison'
import type { SupplyChainComparisonDto } from './dtos/supply-chain-comparison'

export function serializeSupplyChainInput(
  input: SupplyChainComparisonInput,
): SupplyChainDraftCanonicalInput {
  if (input.contractVersion !== 'token-supply-chain/1') throw new PlatformError('MALFORMED_REQUEST')
  const cash = input.contractCash
  return {
    ...input,
    contractVersion: 'token-supply-chain/1',
    alternatives: input.alternatives.map(alternativeToDto),
    contractCash: cash
      ? {
          futureCash: {
            keep: enterpriseCostToDto(cash.futureCash.keep),
            change: enterpriseCostToDto(cash.futureCash.change),
            incrementalOutflow: enterpriseCostToDto(cash.futureCash.incrementalOutflow),
            cashSavings: enterpriseCostToDto(cash.futureCash.cashSavings),
          },
          paymentSubsets: {
            initial: enterpriseCostToDto(cash.paymentSubsets.initial),
            transition: enterpriseCostToDto(cash.paymentSubsets.transition),
            dual_operation: enterpriseCostToDto(cash.paymentSubsets.dual_operation),
          },
          allocatedPeriodCostChange: cash.allocatedPeriodCostChange
            ? enterpriseCostToDto(cash.allocatedPeriodCostChange)
            : null,
          syntheticDependency: cash.syntheticDependency,
        }
      : null,
  }
}
export function hydrateSupplyChainInput(
  input: SupplyChainDraftCanonicalInput,
): SupplyChainComparisonInput {
  const cash = input.contractCash
  return {
    ...input,
    alternatives: input.alternatives.map((row) => ({
      ...row,
      components: row.components.map((component) => ({
        ...component,
        costLines: component.costLines.map((line) => ({
          ...line,
          cost: enterpriseCostFromDto(line.cost),
        })),
      })),
    })),
    contractCash: cash
      ? {
          futureCash: {
            keep: enterpriseCostFromDto(cash.futureCash.keep),
            change: enterpriseCostFromDto(cash.futureCash.change),
            incrementalOutflow: enterpriseCostFromDto(cash.futureCash.incrementalOutflow),
            cashSavings: enterpriseCostFromDto(cash.futureCash.cashSavings),
          },
          paymentSubsets: {
            initial: enterpriseCostFromDto(cash.paymentSubsets.initial),
            transition: enterpriseCostFromDto(cash.paymentSubsets.transition),
            dual_operation: enterpriseCostFromDto(cash.paymentSubsets.dual_operation),
          },
          allocatedPeriodCostChange: cash.allocatedPeriodCostChange
            ? enterpriseCostFromDto(cash.allocatedPeriodCostChange)
            : null,
          syntheticDependency: cash.syntheticDependency,
        }
      : null,
  }
}
export async function createSupplyChainDraftInput(
  hasher: Hasher,
  input: SupplyChainComparisonInput,
  pins: {
    readonly engineArtifactHash: string
    readonly scenarioIds: readonly string[]
    readonly scenarioSelection: 'automatic' | 'explicit'
  },
): Promise<DecisionSupplyChainDraftInput> {
  assertWorkloadHash(pins.engineArtifactHash, 'engineArtifactHash')
  if (!['automatic', 'explicit'].includes(pins.scenarioSelection))
    throw new PlatformError('MALFORMED_REQUEST')
  const canonicalInput = JSON.parse(
    canonicalJson(serializeSupplyChainInput(input)),
  ) as SupplyChainDraftCanonicalInput
  const comparison = await createSupplyChainComparison(
    hasher,
    hydrateSupplyChainInput(canonicalInput),
  )
  return {
    organizationId: input.caseRevision.organizationId,
    dataMode: input.caseRevision.dataMode,
    format: 'token-supply-chain-draft',
    version: 1,
    caseId: input.caseRevision.entityId,
    caseRevisionId: input.caseRevision.id,
    evaluationRunId: null,
    evaluationFingerprint: null,
    comparisonEvaluationRunId: null,
    comparisonEvaluationFingerprint: null,
    sourceManifestHash: comparison.sourceManifestHash,
    engineArtifactHash: pins.engineArtifactHash,
    engineVersion: 'token-supply-chain/1',
    policyVersion: 'token-supply-chain/1',
    analysisKind: 'supply_chain_comparison',
    parameters: { axis: 'none', values: [], searchResolution: null },
    scenarioIds: [...pins.scenarioIds],
    scenarioSelection: pins.scenarioSelection,
    canonicalInput,
  }
}
export async function reproduceSupplyChainComparison(
  hasher: Hasher,
  fixed: DecisionSupplyChainDraftInput,
  document: SupplyChainComparisonDto,
) {
  const reproduced = await createSupplyChainComparison(
    hasher,
    hydrateSupplyChainInput(fixed.canonicalInput),
  )
  if (
    canonicalJson(reproduced) !== canonicalJson(document) ||
    reproduced.sourceManifestHash !== fixed.sourceManifestHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return reproduced
}
