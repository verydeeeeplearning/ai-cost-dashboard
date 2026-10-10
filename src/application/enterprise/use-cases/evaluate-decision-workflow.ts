import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { TcaEvaluationRecord } from '@/application/tca/ports/tca-evaluation-repository'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import {
  DECISION_WORKFLOW_ENGINE_VERSION,
  evaluateDecisionWorkflow,
} from '@/domain/enterprise/decision-workflow-evaluation'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { enterpriseCostFromDto, enterpriseCostToDto } from '../mappers/alternative'
import type { DecisionWorkflowEvaluationDocument } from '../dtos/decision-workflow-evaluation'
import type { DecisionAlternativeResultDto } from '../dtos/decision-evaluation'
import { DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH } from '../decision-workflow-engine-artifact'

export interface FixedDecisionTcaInput {
  readonly alternativeRevisionId: string
  readonly record: TcaEvaluationRecord
  readonly boundary: CostBoundaryRevision
}
export async function evaluateFixedDecisionWorkflow(
  input: {
    readonly caseRevision: DecisionCaseRevision
    readonly alternatives: readonly AlternativeRevision[]
    readonly tcaInputs: readonly FixedDecisionTcaInput[]
  },
  hasher: Hasher,
): Promise<DecisionWorkflowEvaluationDocument> {
  const evaluated = evaluateDecisionWorkflow({
    ...input,
    costs: input.tcaInputs.map(({ alternativeRevisionId, record, boundary }) => ({
      alternativeRevisionId,
      boundary,
      outcome: record.document.result.outcome,
      result: {
        ...record.document.result,
        total: enterpriseCostFromDto(record.document.result.total),
        unallocated: enterpriseCostFromDto(record.document.result.unallocated),
        rows: record.document.result.rows.map((row) => ({
          ...row,
          cost: enterpriseCostFromDto(row.cost),
        })),
      },
    })),
  })
  const inputManifest: DecisionWorkflowEvaluationDocument['result']['inputManifest'] = {
    engineVersion: DECISION_WORKFLOW_ENGINE_VERSION,
    engineArtifactHash: DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH,
    comparisonScope: {
      period: input.caseRevision.period,
      currency: input.caseRevision.currency,
      costBasis: input.caseRevision.costBasis,
      outcomeDefinitionRevisionId: input.caseRevision.outcomeDefinitionRevisionId,
      requirementRevisionId: input.caseRevision.requirementRevisionId,
    },
    caseInput: evaluated.inputManifest,
    tcaInputs: input.tcaInputs
      .map(({ alternativeRevisionId, record, boundary }) => ({
        alternativeRevisionId,
        runId: record.id,
        fingerprint: record.document.fingerprint,
        inputHash: record.document.inputHash,
        resultHash: record.document.resultHash,
        engineVersion: record.document.engineVersion,
        engineArtifactHash: record.document.engineArtifactHash ?? null,
        policyVersion: record.document.policyVersion,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
      }))
      .sort(
        (a, b) =>
          a.alternativeRevisionId.localeCompare(b.alternativeRevisionId) ||
          a.runId.localeCompare(b.runId),
      ),
  }
  const result = {
    ...evaluated,
    inputManifest,
    alternativeResults: evaluated.alternativeResults.map((alternative) => ({
      ...alternative,
      costs: Object.fromEntries(
        Object.entries(alternative.costs).map(([basis, cost]) => [
          basis,
          enterpriseCostToDto(cost),
        ]),
      ) as DecisionAlternativeResultDto['costs'],
      totalCost: enterpriseCostToDto(alternative.totalCost),
      unitCost: enterpriseCostToDto(alternative.unitCost),
      humanMinutes: alternative.humanMinutes?.toString() ?? null,
      knownPartialHumanMinutes: alternative.knownPartialHumanMinutes.toString(),
    })),
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)),
    resultHash = await hasher.sha256Hex(canonicalJson(result))
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({
      engineVersion: DECISION_WORKFLOW_ENGINE_VERSION,
      inputManifestHash,
      resultHash,
    }),
  )
  return {
    format: 'ai-cost-dashboard/decision-workflow-evaluation' as const,
    version: 1 as const,
    engineVersion: DECISION_WORKFLOW_ENGINE_VERSION,
    engineArtifactHash: DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH,
    inputManifestHash,
    resultHash,
    fingerprint,
    result,
  }
}
