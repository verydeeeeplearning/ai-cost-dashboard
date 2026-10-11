import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { ReadDecisionPortfolio } from '@/application/enterprise/use-cases/read-decision-portfolio'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'

it('E1 부분 원가와 처리권 회수 후 읽기를 보존하고 응답 직전 공개 읽기권 회수를 거부합니다', async () => {
  const fixture = await createDecisionModelWorkflowFixture()
  const f = fixture.f
  try {
    const workflow = await fixture.workflow.execute(f.context, fixture.input, f.clock)
    const deps = {
      ...f.deps,
      capabilities: enterpriseCapabilities({ ...f.deps.capabilities, portfolios: true }),
    }
    const investments = new EnterpriseInvestments(deps)
    const baseline = workflow.document.result.inputManifest.caseInput.baselineAlternativeRevisionId
    const candidate = workflow.document.result.alternativeResults.find(
      (row) => row.alternativeRevisionId !== baseline,
    )!
    const choiceId = randomUUID()
    const period = workflow.document.result.inputManifest.comparisonScope.period
    const portfolio = await investments.revisePortfolio(f.context, {
      scope: fixture.input.scope,
      fields: {
        name: '합성 E1 검토 조합',
        purpose: '공개 원천의 현재 권리 재확인',
        period,
        currency: 'KRW',
        baselineRevisionId: null,
        choices: [
          {
            id: choiceId,
            caseRevisionId: workflow.caseRevisionId,
            alternativeRevisionId: candidate.alternativeRevisionId,
            evaluationRunId: workflow.id,
            evaluationFingerprint: workflow.document.fingerprint,
            startsAt: period.start,
            readyAt: period.start,
            scale: '1',
            laborRoleId: 'reviewer',
            required: false,
            dependsOnChoiceIds: [],
            exclusiveGroupId: null,
            resourceUsageRevisionIds: [],
          },
        ],
        selectedChoiceIds: [choiceId],
        resourcePoolRevisionIds: [],
        constraints: [],
      },
    })
    const target = {
      scope: fixture.input.scope,
      portfolioId: portfolio.identity.id,
      revisionId: portfolio.revision.id,
    }
    const preview = await investments.preview(f.context, target)
    const fixed = await investments.freeze(f.context, {
      ...target,
      expectedGeneration: 1,
      previewFingerprint: preview.fingerprint,
    })
    const input = {
      scope: fixture.input.scope,
      portfolioId: portfolio.identity.id,
      evaluationId: fixed.id,
      fingerprint: fixed.document.fingerprint,
    }
    const view = await new ReadDecisionPortfolio(deps).execute(f.context, input)
    expect(view.evaluation?.g08.costs.period_cost).toEqual(candidate.totalCost)
    expect(view.evaluation?.document.result.costScope).toBe('direct_only')
    expect(view.evaluation?.document.result.syntheticDependency).toBe(true)
    const plan = preparePublishedPublicEconomicSources().find(
      (row) => row.revisionId === 'gemini-api-2026-10-11',
    )!
    const source = f.planning.publicSources.find((row) => row.revisionId === plan.revisionId)!
    const review = new ReviewEnterpriseSourceRights({
      uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    await review.execute(
      f.context.actor,
      { scope: 'public' },
      source.source.source.id,
      { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
      { revisionId: source.rights.id, generation: 1 },
    )
    expect(
      (await new ReadDecisionPortfolio(deps).execute(f.context, input)).evaluation?.document,
    ).toEqual(fixed.document)
    const original = f.unitOfWork.readSnapshot.bind(f.unitOfWork)
    let snapshots = 0
    const unitOfWork = {
      run: f.unitOfWork.run.bind(f.unitOfWork),
      writeSnapshot: f.unitOfWork.writeSnapshot.bind(f.unitOfWork),
      readSnapshot: (async (work) => {
        const position = ++snapshots
        const result = await original(work)
        if (position === 1) {
          const control = await original((tx) =>
            tx.evidence.getSourceControl({ scope: 'public' }, source.source.source.id),
          )
          if (!control?.currentRightsRevisionId) throw new Error('현재 권리가 필요합니다.')
          await review.execute(
            f.context.actor,
            { scope: 'public' },
            source.source.source.id,
            {
              ...plan.rights,
              permissions: { ...plan.rights.permissions, read: 'denied', process: 'denied' },
            },
            { revisionId: control.currentRightsRevisionId, generation: control.rightsGeneration },
          )
        }
        return result
      }) as typeof f.unitOfWork.readSnapshot,
    }
    await expect(
      new ReadDecisionPortfolio({ ...deps, unitOfWork }).execute(f.context, input),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(snapshots).toBe(2)
  } finally {
    await f.close()
  }
}, 60_000)
