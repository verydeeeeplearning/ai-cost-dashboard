import { createHash } from 'node:crypto'
import type { DecisionReviewView } from '@/application/enterprise/dtos/decision-review'
import { evaluateFixedDecisionWorkflow } from '@/application/enterprise/use-cases/evaluate-decision-workflow'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { contractTransitionResultDto } from '@/application/enterprise/dtos/contract-transition-preview'
import { evaluateContractTransitionTimeline } from '@/domain/enterprise/contract-transition-timeline'
import {
  caseRevision,
  decisionScope,
  makeAlternative,
  uid,
} from '../unit/domain/enterprise/decision-fixtures'
import { decisionWorkspaceScreenFixture } from './decision-workspace-screen'
import { timelineFixture } from './contract-transition-fixture'
import { summarizePaymentClassification } from '@/domain/enterprise/payment-classification'

/** 화면 상태 시험 전용입니다. 실제 저장·권한·금액 대사는 SQL 시험에서 확인합니다. */
export async function decisionReviewUiFixture(): Promise<DecisionReviewView> {
  const workspace = await decisionWorkspaceScreenFixture(),
    packet = timelineFixture()
  const document = await evaluateFixedDecisionWorkflow(
    { caseRevision, alternatives: [makeAlternative(6), makeAlternative(8)], tcaInputs: [] },
    { sha256Hex: async (v) => createHash('sha256').update(v).digest('hex') },
  )
  const evaluation = {
    ...decisionScope,
    id: workspace.context.evaluationRunId,
    caseRevisionId: caseRevision.id,
    createdBy: uid(101),
    createdAt: workspace.freshness.evaluationCreatedAt,
    document,
  }
  const action = { allowed: false, reasonCode: 'FORBIDDEN' }
  const paymentClassification = investmentToJson(
    summarizePaymentClassification(
      packet,
      packet.period,
      packet.currency,
      packet.keep.map((item) => item.contract),
      null,
    ),
  ) as DecisionReviewView['g06']['alternatives'][number]['paymentClassification']
  return {
    ...decisionScope,
    caseId: caseRevision.entityId,
    caseRevision,
    workspace: { ...workspace, basis: { ...workspace.basis, fingerprint: document.fingerprint } },
    evaluation,
    alternatives: workspace.decisionCase.alternatives,
    currentDecision: null,
    currentDecisionMatchesEvaluation: false,
    reviewRequests: {
      ...decisionScope,
      caseId: caseRevision.entityId,
      caseRevisionId: caseRevision.id,
      evaluationRunId: evaluation.id,
      evaluationFingerprint: document.fingerprint,
      items: [],
      reviewerOptions: { users: [], roles: [] },
      canCreate: false,
      reviewedMeans: 'review_only',
    },
    relatedInvestments: [],
    g06: {
      basis: 'fixed_contract_payment_events',
      initialExpenditure: {
        status: 'unknown',
        reasonCode: 'INITIAL_PAYMENT_CLASSIFICATION_UNFIXED',
        missingFields: ['phase'],
      },
      capitalExpenditure: {
        status: 'unknown',
        reasonCode: 'CAPITAL_PAYMENT_SCHEDULE_UNFIXED',
        missingFields: ['nature'],
      },
      paymentClassifications: { selected: null, candidates: [] },
      sourceLedgers: [],
      alternatives: [
        {
          alternativeRevisionId: uid(6),
          contracts: investmentToJson(
            packet.keep.map((p) => p.contract),
          ) as DecisionReviewView['g06']['alternatives'][number]['contracts'],
          timeline: contractTransitionResultDto(evaluateContractTransitionTimeline(packet)),
          reasonCode: null,
          paymentClassification,
        },
      ],
    },
    actions: {
      recordSelection: action,
      createReviewRequest: action,
      selectInvestment: action,
      approveInvestment: action,
      linkBudget: action,
    },
    syntheticDependency: true,
  }
}
