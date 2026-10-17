import { createHash } from 'node:crypto'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import { evaluateFixedDecisionWorkflow } from '@/application/enterprise/use-cases/evaluate-decision-workflow'
import { decisionComparisonGraphs } from '@/application/enterprise/mappers/decision-comparison-graphs'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  caseRevision as fixtureCaseRevision,
  decisionScope,
  makeAlternative,
  uid,
} from '../unit/domain/enterprise/decision-fixtures'

/** 표현·상호작용 시험용이며 실제 저장·산술 검증은 SQL/HTTP 시험에서 수행합니다. */
export async function decisionWorkspaceScreenFixture(
  scope: EnterpriseScope = decisionScope,
): Promise<DecisionWorkspaceDto> {
  const caseRevision = {
    ...fixtureCaseRevision,
    ...scope,
    targets: fixtureCaseRevision.targets.map((target) => ({ ...target, ...scope })),
  }
  const alternatives = [
    { ...makeAlternative(6), name: '현행 상담 지원', changeType: 'status_quo' as const },
    { ...makeAlternative(8), name: 'API 구성 개선' },
  ].map((alternative) => ({
    ...alternative,
    ...scope,
    components: alternative.components.map((component) => ({
      ...component,
      target: component.target ? { ...component.target, ...scope } : null,
    })),
  }))
  const document = await evaluateFixedDecisionWorkflow(
    { caseRevision, alternatives, tcaInputs: [] },
    { sha256Hex: async (v) => createHash('sha256').update(v).digest('hex') },
  )
  const record = {
    ...scope,
    id: uid(90),
    caseRevisionId: caseRevision.id,
    document,
    createdBy: uid(101),
    createdAt: '2026-10-11T00:00:00Z',
  }
  const graphs = decisionComparisonGraphs(record)
  const points = graphs.table.map((point, index) => ({
    ...point,
    cost:
      index === 0
        ? {
            status: 'unknown' as const,
            reasonCode: 'COST_COVERAGE_UNKNOWN',
            missingFields: ['labor'],
            knownPartial: { amount: '12345.678901234567', currency: 'KRW' },
          }
        : point.cost,
  }))
  return {
    format: 'ai-cost-dashboard/decision-view',
    version: 1,
    viewKind: 'workspace',
    context: { ...graphs.context, caseId: caseRevision.entityId },
    basis: graphs.basis,
    comparisonScope: graphs.comparisonScope,
    syntheticDependency: true,
    decisionCase: {
      decisionCase: {
        ...scope,
        id: caseRevision.entityId,
        currentRevisionId: caseRevision.id,
        generation: 1,
        createdAt: record.createdAt,
        updatedAt: record.createdAt,
        createdBy: record.createdBy,
        archivedAt: null,
      },
      revision: caseRevision,
      alternatives: alternatives.map(alternativeToDto),
      currentDecisionRecordId: null,
    },
    availability: 'partial',
    freshness: {
      generatedAt: record.createdAt,
      evaluationCreatedAt: record.createdAt,
      currentCaseRevisionId: caseRevision.id,
      headChanged: false,
      dataThrough: null,
      sourceStatus: 'not_checked',
      sourceCount: null,
      hasMore: null,
      collectionBasis: null,
      reasonCodes: ['SOURCE_FRESHNESS_NOT_CONNECTED'],
    },
    summary: {
      baselineAlternativeRevisionId: uid(6),
      fullTcaRanking: [],
      selectionRecommended: false,
    },
    charts: [
      { graphId: 'G01', status: 'not_available', reasonCode: 'GRAPH_NOT_IMPLEMENTED' },
      { graphId: 'G02', status: 'not_available', reasonCode: 'GRAPH_NOT_IMPLEMENTED' },
      ...graphs.graphs.map((g) => ({
        graphId: g.graphId,
        status: 'available' as const,
        payload: { ...g, points },
      })),
      { graphId: 'G05', status: 'not_available', reasonCode: 'GRAPH_NOT_IMPLEMENTED' },
    ],
    table: points,
    evidenceNeeds: [],
    actions: [
      {
        actionId: 'read_graph_details',
        available: true,
        reasonCodes: [],
        requiresMutationRecheck: false,
      },
      {
        actionId: 'evaluate_automatic',
        available: true,
        reasonCodes: [],
        requiresMutationRecheck: true,
      },
    ],
  }
}
