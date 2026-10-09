import { randomUUID } from 'node:crypto'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { PortfolioChoice } from '@/domain/enterprise/portfolio'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseReviewUnitOfWork } from '@/infrastructure/db/enterprise-review-unit-of-work'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import type { createUiExportFixture } from './enterprise-ui-export-fixture'
import type { EnterpriseServiceApiDependencies } from '@/infrastructure/http/routes/enterprise-services-api'
import { fixedEvidenceRevision } from './enterprise-evidence'
import { callRoute } from './http'
import { ORG_ID } from './platform-db'

/** PF-Q4 합성 A/C/S를 실제 정식 저장·고정 평가로 만들며 승인은 추가하지 않는다. */
export async function seedUiExportPortfolio(
  fixture: Omit<Awaited<ReturnType<typeof createUiExportFixture>>, 'dataDirectory'>,
  deps: EnterpriseServiceApiDependencies,
) {
  const f = {
    ...fixture,
    deps,
    request: (path: string, method: string, body: unknown) =>
      new Request(`http://127.0.0.1:3188${path}`, {
        method,
        headers: {
          Authorization: 'Bearer synthetic-session',
          'Content-Type': 'application/json',
          Origin: 'http://127.0.0.1:3188',
          'Idempotency-Key': randomUUID(),
        },
        body: JSON.stringify(body),
      }),
  }
  try {
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const period = { start: '2026-10-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
    const context = {
      actor: await f.deps.currentActor.current(),
      requestId: 'pf-q4-review',
      now: new Date('2026-10-07T00:00:00Z'),
    }
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const dependencies = {
      ...f.deps,
      unitOfWork,
      idempotency: {
        store: f.deps.idempotency!.store,
        hasher: f.deps.idempotency!.hasher,
        unitOfWork,
      },
      requestNow: () => context.now,
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        portfolios: true,
      }),
    }
    const services = new BusinessServices(dependencies),
      decisions = new EnterpriseDecisions(dependencies)
    const rows = [
      { code: 'A', name: '상담 초안 실증', amount: '4000000', minutes: '3600' },
      { code: 'C', name: '개발 업무 지원', amount: '3000000', minutes: '1800' },
      { code: 'S', name: '공통 평가 기반', amount: '3000000', minutes: '2400' },
    ] as const
    const choices: PortfolioChoice[] = []
    const cases = []
    for (const row of rows) {
      const service = await services.create(context, {
        scope,
        fields: {
          name: `PF-Q4 ${row.code} ${row.name}`,
          purpose: '명시적 합성 초기 실증',
          ownerRole: 'engineer',
          consumerScope: '시연 업무',
          organizationalUnitId: null,
          effectivePeriod: period,
        },
      })
      const target = {
        type: 'service' as const,
        serviceId: service.service.id,
        serviceRevisionId: service.revision.id,
      }
      const canary = fixedEvidenceRevision({
        ...f.applicability,
        id: randomUUID(),
        entityId: randomUUID(),
        target: {
          type: 'business_service' as const,
          entityId: service.service.id,
          revisionId: service.revision.id,
        },
      })
      await unitOfWork.writeSnapshot((tx) => tx.evidence.insertApplicability(canary))
      const decision = await decisions.create(context, {
        scope,
        logicalCommandId: randomUUID(),
        fields: {
          name: `PF-Q4 ${row.code}`,
          purpose: row.name,
          decisionType: 'operating_model',
          ownerRole: 'engineer',
          targets: [target],
          period,
          currency: 'KRW',
          costBasis: 'cash',
          outcomeDefinitionRevisionId: null,
          requirementRevisionId: null,
          costBoundaryRevisionId: null,
          deadline: null,
          reviewPolicyRevisionId: null,
          constraints: [],
          baselineKey: 'base',
          candidates: ['base', 'plan'].map((key) => ({
            key,
            name: `${row.code} ${key}`,
            changeType: 'human' as const,
            period,
            costCoverage: 'direct_only' as const,
            missingCostFields: [],
            qualityRatio: null,
            outcome: { status: 'unknown' as const, reasonCode: 'DEMO_OUTCOME_UNCONFIRMED' },
            components: [
              {
                target,
                execution: null,
                period,
                humanMinutes: row.minutes,
                costLines: [
                  {
                    economicEventKey: `PF-Q4-${row.code}-${key}`,
                    sourceLineKey: `PF-Q4-${row.code}`,
                    recognitionBasis: 'cash' as const,
                    period,
                    inclusion: 'included' as const,
                    exclusionReason: null,
                    includedInEconomicEventKey: null,
                    cost: {
                      status: 'calculated' as const,
                      value: { amount: row.amount, currency: 'KRW' },
                    },
                  },
                ],
              },
            ],
            assumptions: [
              {
                field: 'cost_and_labor',
                statement: 'PF-Q4 합성 가정이며 실제 지출·실측 공수·실현 성과가 아닙니다.',
              },
            ],
            evidence: [
              ...(row.code === 'A'
                ? [
                    {
                      ...scope,
                      scope: 'organization' as const,
                      dataType: f.source.sourceKind,
                      revisionId: f.evidence.id,
                      applicabilityRevisionId: canary.id,
                    },
                  ]
                : []),
              {
                scope: 'public' as const,
                dataType: 'synthetic_fixture' as const,
                revisionId: `PF-Q4-${row.code}-demo-v1`,
                applicabilityRevisionId: 'PF-Q4-demo-only-v1',
              },
            ],
          })),
        },
      })
      const input = {
        scope,
        caseId: decision.decisionCase.id,
        expectedCaseRevisionId: decision.revision.id,
      }
      const preview = await decisions.preview(context, input)
      const evaluation = await decisions.freeze(context, {
        ...input,
        logicalCommandId: randomUUID(),
        previewFingerprint: preview.previewFingerprint,
      })
      choices.push({
        id: randomUUID(),
        caseRevisionId: decision.revision.id,
        alternativeRevisionId: decision.alternatives[1]!.id,
        evaluationRunId: evaluation.id,
        evaluationFingerprint: evaluation.document.fingerprint,
        startsAt: period.start,
        readyAt: period.start,
        scale: '1',
        laborRoleId: 'engineer',
        required: false,
        dependsOnChoiceIds: [],
        exclusiveGroupId: null,
        resourceUsageRevisionIds: [],
      })
      cases.push({ code: row.code, decision, evaluation, service })
    }
    // C의 공통 기반 S 의존과 S 비용/공수 원천을 각각 한 사건으로 저장한다.
    choices[1] = { ...choices[1]!, dependsOnChoiceIds: [choices[2]!.id] }
    const fields = {
      name: 'PF-Q4 · A+C+S 합성 고정 검토',
      purpose: 'P01 고정 현금 1천만원·130시간·품질 미확인·승인 전',
      period,
      currency: 'KRW',
      baselineRevisionId: null,
      choices,
      selectedChoiceIds: choices.map((c) => c.id),
      resourcePoolRevisionIds: [],
      constraints: [
        {
          id: randomUUID(),
          kind: 'cash' as const,
          period,
          limit: { amount: '10000000', currency: 'KRW' },
          costScope: 'direct_only' as const,
        },
        {
          id: randomUUID(),
          kind: 'human_minutes' as const,
          period,
          roleId: 'engineer',
          limit: '9600',
        },
        ...choices.map((choice) => ({
          id: randomUUID(),
          kind: 'quality' as const,
          choiceId: choice.id,
          minimumRatio: '0.9',
        })),
      ],
    }
    const routes = createEnterpriseInvestmentRoutes(dependencies)
    const create = await callRoute(
      routes.portfolioCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/portfolios`, 'POST', {
        dataMode: 'demo',
        fields,
      }),
      { organizationId: ORG_ID },
    )
    if (create.status !== 201)
      throw new Error(`PF-Q4 조합 생성 실패 ${JSON.stringify(create.body)}`)
    const portfolio = create.body as {
      identity: { id: string }
      revision: { id: string; selectedChoiceIds: string[] }
    }
    const params = { organizationId: ORG_ID, portfolioId: portfolio.identity.id }
    const base = `/api/organizations/${ORG_ID}/enterprise/portfolios/${portfolio.identity.id}`
    const preview = await callRoute(
      routes.portfolioPreview,
      f.request(`${base}/previews`, 'POST', {
        dataMode: 'demo',
        revisionId: portfolio.revision.id,
      }),
      params,
    )
    if (preview.status !== 200)
      throw new Error(`PF-Q4 미리보기 실패 ${JSON.stringify(preview.body)}`)
    const frozen = await callRoute(
      routes.portfolioFreeze,
      f.request(`${base}/evaluations`, 'POST', {
        dataMode: 'demo',
        revisionId: portfolio.revision.id,
        expectedGeneration: 1,
        previewFingerprint: (preview.body as { fingerprint: string }).fingerprint,
      }),
      params,
    )
    if (frozen.status !== 201) throw new Error(`PF-Q4 고정 실패 ${JSON.stringify(frozen.body)}`)
    const fixed = frozen.body as {
      id: string
      document: import('@/application/enterprise/dtos/portfolio-evaluation').PortfolioEvaluationDocument
    }
    return {
      ...f,
      scope,
      period,
      context,
      dependencies,
      unitOfWork,
      fields,
      portfolio,
      fixed,
      cases,
      choices,
      routes,
      reviewDependencies: {
        ...f.deps,
        unitOfWork: new DrizzleEnterpriseReviewUnitOfWork(f.database.db),
        cursorSigner: new HmacEnterpriseReviewCursor(new Uint8Array(32).fill(101)),
        requestNow: () => context.now,
        authorizationNow: () => context.now,
      },
      investments: new EnterpriseInvestments(dependencies),
    }
  } catch (e) {
    await f.database.close()
    throw e
  }
}
