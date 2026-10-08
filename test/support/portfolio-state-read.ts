import {
  evidenceBytes,
  evidenceSource,
  evidenceRights,
  evidenceCapture,
  evidenceRevision,
  evidenceAvailable,
  fixedEvidenceRevision,
} from './enterprise-evidence'
import type {
  EnterpriseEvidenceContext,
  EnterpriseApplicabilityRevision,
} from '@/domain/enterprise/evidence-source'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { callRoute } from './http'
import { investmentDigest } from '@/infrastructure/persistence/enterprise-investment-schema'
import type { ApproveBaselineDto } from '@/application/platform/dtos/budgets'
import { linkReservedBudget } from '@/domain/enterprise/budget-commitment-link'
import { randomUUID } from 'node:crypto'
import { DrizzleEnterprisePortfolioRepository } from '@/infrastructure/db/repositories/enterprise-portfolio-repository'
import { DrizzleEnterpriseBudgetLinkRepository } from '@/infrastructure/db/repositories/enterprise-budget-link-repository'
import { DrizzleEnterpriseCommercialContractRepository } from '@/infrastructure/db/repositories/enterprise-commercial-contract-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type { BudgetCommitmentLink } from '@/domain/enterprise/budget-commitment-link'
import type { PortfolioAuthorizationRecord } from '@/domain/enterprise/portfolio-authorization'
import { createInvestmentFixture } from './enterprise-investments'
import { USER_ID } from './platform-db'

/** 기존 고정 조합 fixture를 사용한 합성 DB 사건이다. 실제 투자 승인·지급을 뜻하지 않는다. */
export async function createPortfolioStateFixture() {
  const f = await createInvestmentFixture('USD', 'demo')
  const evaluation = {
    ...f.scope,
    id: randomUUID(),
    portfolioRevisionId: f.portfolio.id,
    createdAt: f.time,
    createdBy: USER_ID,
    document: f.document,
  }
  const authorization: PortfolioAuthorizationRecord = {
    ...f.scope,
    id: randomUUID(),
    portfolioRevisionId: f.portfolio.id,
    evaluationRunId: evaluation.id,
    fingerprint: evaluation.document.fingerprint,
    period: f.period,
    budgetBasis: 'period_cost',
    limit: Money.of(Decimal.parse('10000000'), 'USD'),
    reason: '합성 독립 투자 한도',
    conditions: ['mock 자료로 검토한다.'],
    approvedAt: f.time,
    approvedBy: USER_ID,
    supersedesAuthorizationId: null,
  }
  await f.database.db.transaction(async (tx) => {
    const repo = new DrizzleEnterprisePortfolioRepository(tx as unknown as PlatformDatabase, true)
    await repo.insert(f.identity)
    await repo.saveRevision(f.scope, {
      revision: f.portfolio,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await repo.insertEvaluation(evaluation)
  })
  const write = <T>(work: (repo: DrizzleEnterpriseBudgetLinkRepository) => Promise<T>) =>
    f.database.db.transaction((tx) =>
      work(new DrizzleEnterpriseBudgetLinkRepository(tx as unknown as PlatformDatabase, true)),
    )
  async function approve() {
    await f.database.db.transaction((tx) =>
      new DrizzleEnterprisePortfolioRepository(
        tx as unknown as PlatformDatabase,
        true,
      ).insertAuthorization(authorization, { expectedCurrentAuthorizationId: null }),
    )
  }
  async function reserve(amount = '4000000') {
    const link: BudgetCommitmentLink = {
      ...f.scope,
      id: randomUUID(),
      allocationId: randomUUID(),
      authorizationId: authorization.id,
      portfolioRevisionId: f.portfolio.id,
      amount: Money.of(Decimal.parse(amount), 'USD'),
      period: f.period,
      budgetBasis: authorization.budgetBasis,
      status: 'reserved',
      baseline: null,
      supersedesLinkId: null,
    }
    await write((repo) =>
      repo.replaceCurrentLink(f.scope, {
        expectedAuthorizationId: authorization.id,
        expectedCurrentLinkId: null,
        next: link,
        superseded: null,
      }),
    )
    return link
  }
  async function pay(allocationId: string, amount = '1000000') {
    const identity = { ...f.identity, id: randomUUID() },
      revisionId = randomUUID()
    const evidence = {
      scope: 'public' as const,
      dataType: 'synthetic_fixture' as const,
      revisionId: 'mock-payment-v1',
      applicabilityRevisionId: 'demo-cash-v1',
    }
    const revision = {
      ...f.scope,
      id: revisionId,
      entityId: identity.id,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: f.time,
      createdBy: USER_ID,
      name: '합성 지급 계약',
      counterparty: '합성 공급자',
      status: 'hypothesis' as const,
      currency: 'USD',
      effectivePeriod: f.period,
      publicPriceReleaseId: null,
      executedAt: null,
      renewalNoticeAt: null,
      renewalNoticeTimeZone: null,
      termination: 'unknown' as const,
      recognitionPolicyRevisionId: null,
      evidence: [evidence],
      paymentEvents: [
        {
          ...f.scope,
          id: 'mock-payment-v1',
          at: f.period.start,
          amount: Money.of(Decimal.parse('-' + amount), 'USD'),
          kind: 'payment' as const,
          paymentStatus: 'paid' as const,
          confidence: 'hypothesis' as const,
          originRevision: { entityId: identity.id, revisionId },
          evidence: [evidence],
        },
      ],
    }
    await f.database.db.transaction(async (tx) => {
      const repo = new DrizzleEnterpriseCommercialContractRepository(
        tx as unknown as PlatformDatabase,
        true,
      )
      await repo.insert(identity)
      await repo.saveRevision(f.scope, {
        revision: { ...revision, payloadHash: computeInvestmentRevisionHash(revision) },
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    await write((repo) =>
      repo.appendAllocationPayment(f.scope, {
        allocationId,
        contractRevisionId: revisionId,
        cashEventId: 'mock-payment-v1',
      }),
    )
    return revision
  }
  async function mappingEvidence() {
    const context: EnterpriseEvidenceContext = { scope: 'public' }
    const catalog = (
      await f.database.client.query<{ id: string }>(
        "select id from reference_revisions where scope_key='public' order by id limit 1",
      )
    ).rows[0]
    if (!catalog) throw new Error('기존 고정 catalog 참조가 필요하다.')
    const meta = () => ({
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: f.time,
      createdBy: USER_ID,
    })
    const source = fixedEvidenceRevision({
      ...evidenceSource,
      ...meta(),
      context,
      sourceKind: 'user_assumption' as const,
      sourceLocation: 'upload:mock-period-interpretation',
      publisher: '합성 기간 해석 fixture',
    })
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      ...meta(),
      sourceRevisionId: source.id,
      sourceKind: source.sourceKind,
    })
    const capture = fixedEvidenceRevision({
      ...evidenceCapture,
      ...meta(),
      context,
      sourceRevisionId: source.id,
      rightsRevisionId: rights.id,
      capture: { ...evidenceCapture.capture, sourceLocation: source.sourceLocation },
    })
    const evidence = fixedEvidenceRevision({
      ...evidenceRevision,
      ...meta(),
      context,
      sourceRevisionId: source.id,
      captureRevisionId: capture.id,
      rightsRevisionId: rights.id,
      referenceRevisionId: null,
      provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
    })
    const state = fixedEvidenceRevision({
      ...evidenceAvailable,
      ...meta(),
      context,
      sourceRevisionId: source.id,
    })
    const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
      ...meta(),
      context,
      evidenceContext: context,
      evidenceRevisionId: evidence.id,
      target: { type: 'catalog_reference', revisionId: catalog.id },
      status: 'approximate',
      reviewedAs: 'general_reference',
      differences: ['원본 기간과 투자 검토 기간을 해석한 합성 가정이다.'],
      reason: 'mock 기간 해석 근거를 고정한다.',
      reviewerId: USER_ID,
      reviewedAt: f.time,
    })
    await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
      await tx.evidence.insertSource({
        context,
        id: source.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: f.time,
        updatedAt: f.time,
        createdBy: USER_ID,
      })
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
    return { source, rights, state, evidence, applicability, context }
  }
  async function linkBudget(legacyOpaque = false) {
    const proof = await mappingEvidence()
    const project = await f.project(),
      scenario = await f.scenario(project.id)
    const response = await callRoute(
      createBudgetApiRoutes(f.deps).F2,
      f.request('/api/projects/' + project.id + '/budget-baselines', 'POST', {
        runId: scenario.run.id,
        reason: '합성 고정 원본',
        expectedCurrentBaselineId: null,
      }),
      { projectId: project.id },
    )
    if (response.status !== 201)
      throw new Error('기존 예산 승인 실패: ' + JSON.stringify(response.body))
    const baseline = (response.body as ApproveBaselineDto).baseline
    const snapshot = (
      await f.database.client.query<{ snapshot: unknown }>(
        'select snapshot from budget_baselines where id=$1',
        [baseline.id],
      )
    ).rows[0]!.snapshot
    const identity = { ...f.identity, id: randomUUID() }
    const value = {
      ...f.scope,
      id: randomUUID(),
      entityId: identity.id,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: f.time,
      createdBy: USER_ID,
      baselineId: baseline.id,
      projectId: project.id,
      sourceSnapshotHash: investmentDigest(snapshot),
      selectedPeriodIds: [baseline.snapshot.periods[0]!.periodId],
      period: f.period,
      budgetBasis: 'period_cost' as const,
      interpretation: '원본 첫 기간의 합성 명시 매핑',
      evidence: [
        {
          scope: 'public' as const,
          dataType: 'user_assumption' as const,
          revisionId: legacyOpaque ? 'legacy-mapping-assumption-v1' : proof.evidence.id,
          applicabilityRevisionId: legacyOpaque
            ? 'legacy-period-review-v1'
            : proof.applicability.id,
        },
      ],
    }
    const mapping = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
    await write((repo) =>
      repo.insertMapping(identity, { baselineId: baseline.id, projectId: project.id }),
    )
    await write((repo) =>
      repo.saveMappingRevision(f.scope, {
        revision: mapping,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    )
    const fixed = await new DrizzleEnterpriseBudgetLinkRepository(
      f.database.db,
    ).readFixedApprovedBaseline(f.scope, baseline.id)
    if (!fixed || fixed.amount.compare(Money.of(Decimal.parse('4000000'), 'USD')) >= 0)
      throw new Error('400만 원래 oracle에 포함할 합성 원본 금액이 필요하다.')
    const current = await reserve(fixed.amount.amount.toString())
    const next = linkReservedBudget(authorization, current, randomUUID(), fixed)
    await write((repo) =>
      repo.replaceCurrentLink(f.scope, {
        expectedAuthorizationId: authorization.id,
        expectedMappingRevisionId: mapping.id,
        expectedCurrentLinkId: current.id,
        ...next,
      }),
    )
    const remaining = await reserve(
      Money.of(Decimal.parse('4000000'), 'USD').minus(fixed.amount).amount.toString(),
    )
    return { mapping, baseline, project, current, linked: next.next, remaining, fixed, proof }
  }
  return { ...f, evaluation, authorization, approve, reserve, pay, write, linkBudget }
}
