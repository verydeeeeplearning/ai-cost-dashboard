import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { createEnterpriseReadPorts } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseReviewReader } from '@/infrastructure/db/repositories/enterprise-review-reader'
import { DrizzleEnterpriseObservationRepository } from '@/infrastructure/db/repositories/enterprise-observation-repository'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { createEnterpriseReviewRoutes } from '@/infrastructure/http/routes/enterprise-reviews-api'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import type { EnterpriseReviewUnitOfWork } from '@/application/enterprise/ports/enterprise-review-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { EnterpriseApplicabilityRevision } from '@/domain/enterprise/evidence-source'
import { createInvestmentFixture } from './enterprise-investments'
import {
  evidenceIdentity,
  evidenceSource,
  evidenceCapture,
  evidenceRights,
  evidenceAvailable,
  evidenceRevision,
  evidenceBytes,
  fixedEvidenceRevision,
} from './enterprise-evidence'
import { USER_ID } from './platform-db'
export const REVIEW_PRIVATE_AMOUNT = '913725'
/** 실제 고객 자료가 아닌 합성 조직 자료를 실제 typed DB에 저장한다. */
export async function createEnterpriseReviewFixture(dataMode: 'demo' | 'customer' = 'demo') {
  const f = await createInvestmentFixture('KRW', dataMode),
    context = { scope: 'organization' as const, ...f.scope },
    source = fixedEvidenceRevision({
      ...evidenceSource,
      context,
      sourceKind: 'organization_invoice' as const,
      sourceUnit: 'KRW',
    }),
    rights = fixedEvidenceRevision({ ...evidenceRights, sourceKind: source.sourceKind }),
    state = fixedEvidenceRevision({ ...evidenceAvailable, context }),
    capture = fixedEvidenceRevision({ ...evidenceCapture, context }),
    evidence = fixedEvidenceRevision({
      ...evidenceRevision,
      context,
      provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
      originalUnit: 'KRW',
    })
  const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: f.time,
    createdBy: USER_ID,
    context,
    evidenceContext: context,
    evidenceRevisionId: evidence.id,
    target: {
      type: 'business_service',
      entityId: f.service.service.id,
      revisionId: f.service.revision.id,
    },
    status: 'exact',
    reviewedAs: 'general_reference',
    differences: [],
    reason: '합성 원가 보고 검증',
    reviewerId: USER_ID,
    reviewedAt: f.time,
  })
  await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
    await tx.evidence.insertSource({ ...evidenceIdentity, context })
    await tx.evidence.saveSourceRevision(context, {
      revision: source,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.saveRightsRevision(context, {
      revision: rights,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.saveSourceState(context, {
      revision: state,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.insertCapture(capture, evidenceBytes)
    await tx.evidence.insertEvidence(evidence)
    await tx.evidence.insertApplicability(applicability)
  })
  const ref = {
      ...f.scope,
      scope: 'organization' as const,
      dataType: source.sourceKind,
      revisionId: evidence.id,
      applicabilityRevisionId: applicability.id,
    },
    target = {
      type: 'service' as const,
      serviceId: f.service.service.id,
      serviceRevisionId: f.service.revision.id,
    },
    decisions = new EnterpriseDecisions(f.dependencies)
  const decision = await decisions.create(f.context, {
    scope: f.scope,
    logicalCommandId: randomUUID(),
    fields: {
      name: '합성 원금 canary 안건',
      purpose: '제한 파생값 제거 검증',
      decisionType: 'operating_model',
      ownerRole: 'operator',
      targets: [target],
      period: f.period,
      currency: 'KRW',
      costBasis: 'period_cost',
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      costBoundaryRevisionId: null,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'base',
      candidates: ['base', 'api'].map((key, index) => ({
        key,
        name: key,
        changeType: 'api' as const,
        period: f.period,
        costCoverage: 'direct_only' as const,
        missingCostFields: [],
        qualityRatio: null,
        outcome: { status: 'unknown' as const, reasonCode: 'OUTCOME_UNCONFIRMED' },
        components: [
          {
            target,
            execution: null,
            period: f.period,
            humanMinutes: '40',
            costLines: [
              {
                economicEventKey: `source-${key}`,
                sourceLineKey: `invoice-${key}`,
                recognitionBasis: 'period_cost' as const,
                period: f.period,
                inclusion: 'included' as const,
                exclusionReason: null,
                includedInEconomicEventKey: null,
                cost: {
                  status: 'calculated' as const,
                  value: { amount: index ? REVIEW_PRIVATE_AMOUNT : '800000', currency: 'KRW' },
                },
              },
            ],
          },
        ],
        assumptions: [{ field: 'cost', statement: '실제 invoice가 아닌 합성 비용 가정' }],
        evidence: [ref],
      })),
    },
  })
  const command = {
      scope: f.scope,
      caseId: decision.decisionCase.id,
      expectedCaseRevisionId: decision.revision.id,
    },
    preview = await decisions.preview(f.context, command),
    evaluation = await decisions.freeze(f.context, {
      ...command,
      logicalCommandId: randomUUID(),
      previewFingerprint: preview.previewFingerprint,
    })
  const choices = [
    {
      ...f.choice,
      caseRevisionId: decision.revision.id,
      alternativeRevisionId: decision.alternatives[1]!.id,
      evaluationRunId: evaluation.id,
      evaluationFingerprint: evaluation.document.fingerprint,
    },
  ]
  const investments = new EnterpriseInvestments(f.dependencies)
  const fields = {
    name: '=SUM(1,2) 합성 고정 보고',
    purpose: '권한과 불변 결과 교차검증',
    period: f.period,
    currency: 'KRW',
    baselineRevisionId: null,
    choices,
    selectedChoiceIds: [choices[0]!.id],
    resourcePoolRevisionIds: [],
    constraints: [],
  }
  const portfolio = await investments.revisePortfolio(f.context, { scope: f.scope, fields }),
    portfolioInput = {
      scope: f.scope,
      portfolioId: portfolio.identity.id,
      revisionId: portfolio.revision.id,
    },
    portfolioPreview = await investments.preview(f.context, portfolioInput),
    frozen = await investments.freeze(f.context, {
      ...portfolioInput,
      expectedGeneration: 1,
      previewFingerprint: portfolioPreview.fingerprint,
    })
  const queries: string[] = [],
    logs: string[] = []
  let snapshotCount = 0,
    hook: ((number: number) => Promise<void>) | null = null
  const readDatabase = drizzle({
    client: f.database.client,
    logger: { logQuery: (q) => queries.push(q) },
  })
  const unitOfWork: EnterpriseReviewUnitOfWork = {
    readSnapshot: async (work) => {
      snapshotCount++
      if (hook) await hook(snapshotCount)
      return readDatabase.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        const common = createEnterpriseReadPorts(db),
          observations = new DrizzleEnterpriseObservationRepository(db)
        return work({
          currentAccess: common.currentAccess,
          enterpriseReviews: new DrizzleEnterpriseReviewReader(db, common, observations),
        })
      })
    },
  }
  const dependencies = {
    ...f.deps,
    unitOfWork,
    hasher: f.deps.hasher,
    cursorSigner: new HmacEnterpriseReviewCursor(new Uint8Array(32).fill(119)),
    requestNow: () => f.context.now,
    authorizationNow: () => f.context.now,
    log: (value: string) => logs.push(value),
  }
  return {
    ...f,
    writeUnitOfWork: f.dependencies.unitOfWork,
    unitOfWork,
    dependencies,
    routes: createEnterpriseReviewRoutes(dependencies),
    source,
    rights,
    state,
    evidence,
    applicability,
    evidenceContext: context,
    decision,
    evaluation,
    portfolio,
    frozen,
    investments,
    queries,
    logs,
    setSnapshotHook: (value: typeof hook) => {
      hook = value
      snapshotCount = 0
    },
    resetSnapshots: () => {
      snapshotCount = 0
    },
  }
}

/** 계약 체결이 아닌 합성 가정이며 실제 저장 원천의 적용 target도 같은 tx로 대사한다. */
export async function seedReviewContractFixture(
  f: Awaited<ReturnType<typeof createEnterpriseReviewFixture>>,
) {
  const identity = {
    ...f.scope,
    id: randomUUID(),
    currentRevisionId: null,
    generation: 0,
    createdAt: f.time,
    updatedAt: f.time,
    createdBy: USER_ID,
    archivedAt: null,
  }
  const revisionId = randomUUID()
  const source = fixedEvidenceRevision({
    ...f.source,
    id: randomUUID(),
    entityId: randomUUID(),
    sourceKind: 'commercial_contract' as const,
  })
  const rights = fixedEvidenceRevision({
    ...f.rights,
    id: randomUUID(),
    entityId: randomUUID(),
    sourceRevisionId: source.id,
    sourceKind: source.sourceKind,
  })
  const state = fixedEvidenceRevision({
    ...f.state,
    id: randomUUID(),
    entityId: randomUUID(),
    sourceRevisionId: source.id,
  })
  const capture = fixedEvidenceRevision({
    ...evidenceCapture,
    context: f.evidenceContext,
    id: randomUUID(),
    entityId: randomUUID(),
    sourceRevisionId: source.id,
    rightsRevisionId: rights.id,
  })
  const evidence = fixedEvidenceRevision({
    ...f.evidence,
    id: randomUUID(),
    entityId: randomUUID(),
    sourceRevisionId: source.id,
    captureRevisionId: capture.id,
    rightsRevisionId: rights.id,
    provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
  })
  const applicability = fixedEvidenceRevision({
    ...f.applicability,
    id: randomUUID(),
    entityId: randomUUID(),
    evidenceRevisionId: evidence.id,
    target: { type: 'commercial_contract' as const, entityId: identity.id, revisionId },
  })
  const input: CommercialContractRevision = {
    ...f.scope,
    id: revisionId,
    entityId: identity.id,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: f.time,
    createdBy: USER_ID,
    name: '합성 계약 목록',
    counterparty: '합성 공급자',
    status: 'hypothesis',
    currency: 'KRW',
    effectivePeriod: f.period,
    publicPriceReleaseId: null,
    executedAt: null,
    renewalNoticeAt: null,
    renewalNoticeTimeZone: null,
    termination: 'unknown',
    recognitionPolicyRevisionId: null,
    paymentEvents: [],
    evidence: [
      {
        ...f.scope,
        scope: 'organization',
        dataType: source.sourceKind,
        revisionId: evidence.id,
        applicabilityRevisionId: applicability.id,
      },
    ],
  }
  const revision = { ...input, payloadHash: computeInvestmentRevisionHash(input) }
  await f.writeUnitOfWork.writeSnapshot(async (tx) => {
    await tx.evidence.insertSource({
      ...evidenceIdentity,
      context: f.evidenceContext,
      id: source.entityId,
    })
    await tx.evidence.saveSourceRevision(f.evidenceContext, {
      revision: source,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.saveRightsRevision(f.evidenceContext, {
      revision: rights,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.saveSourceState(f.evidenceContext, {
      revision: state,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.insertCapture(capture, evidenceBytes)
    await tx.evidence.insertEvidence(evidence)
    await tx.commercialContracts.insert(identity)
    await tx.evidence.insertApplicability(applicability)
    if (
      !(await tx.commercialContracts.saveRevision(f.scope, {
        revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('합성 계약 seed 충돌')
  })
  return { identity, revision }
}
