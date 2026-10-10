import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'
import { DrizzleEnterpriseReviewUnitOfWork } from '@/infrastructure/db/enterprise-review-unit-of-work'
import { createEnterpriseReviewRoutes } from '@/infrastructure/http/routes/enterprise-reviews-api'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { callRoute } from '../../../support/http'
import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import { enterpriseReviewPdfHtml } from '@/infrastructure/enterprise/enterprise-review-pdf'
import { enterpriseReviewCsv } from '@/application/enterprise/use-cases/export-portfolio-review'

describe('워크플로 고정 평가의 보고 조회', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionModelWorkflowFixture>>
  let saved: Awaited<ReturnType<typeof fixture.workflow.execute>>
  let uow: DrizzleEnterpriseReviewUnitOfWork
  let routes: ReturnType<typeof createEnterpriseReviewRoutes>
  beforeAll(async () => {
    fixture = await createDecisionModelWorkflowFixture()
    saved = await fixture.workflow.execute(fixture.f.context, fixture.input, fixture.f.clock)
    uow = new DrizzleEnterpriseReviewUnitOfWork(fixture.f.f.database.db)
    routes = createEnterpriseReviewRoutes({
      ...fixture.f.deps,
      unitOfWork: uow,
      cursorSigner: new HmacEnterpriseReviewCursor(new Uint8Array(32).fill(119)),
      authorizationNow: () => fixture.f.context.now,
    })
  }, 60_000)
  afterAll(async () => fixture?.f.close())
  const read = (fingerprint = saved.document.fingerprint, dataMode = 'demo') => {
    const organizationId = fixture.input.scope.organizationId
    return callRoute(
      routes.readReport,
      fixture.f.f.request(
        `/api/organizations/${organizationId}/enterprise/reviews/decision/${saved.id}?dataMode=${dataMode}&expectedFingerprint=${fingerprint}&projection=full`,
      ),
      { organizationId, reportKind: 'decision', runId: saved.id },
    )
  }
  it('원 문서·미확인 부분값·시연 의존과 TCA 참조를 그대로 반환하고 GET은 쓰지 않습니다', async () => {
    const before = await fixture.counts()
    await uow.readSnapshot(async (tx) => {
      const packet = await tx.enterpriseReviews.getFixed(fixture.input.scope, 'decision', saved.id)
      if (!packet) throw new Error('고정 packet 없음')
      await tx.enterpriseReviews.requireSourceUses(
        packet,
        ['read', 'internal_report'],
        fixture.f.context.now.toISOString(),
        fixture.f.context,
      )
    })
    const response = await read()
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const report = response.body as EnterpriseReviewReport
    expect(report.document).toEqual(saved.document)
    expect(report.fixed.format).toBe('ai-cost-dashboard/decision-workflow-evaluation')
    expect(report.fixed.fingerprint).toBe(saved.document.fingerprint)
    expect(report.syntheticDependency).toBe(true)
    const html = enterpriseReviewPdfHtml(report)
    expect(html).toContain('확인 부분합')
    expect(html).toContain('전체 미확인')
    expect(html).toContain('승인이나 실현 현금 절감')
    expect(enterpriseReviewCsv(report)).toContain('ai-cost-dashboard/decision-workflow-evaluation')
    expect(
      report.engineRefs
        .filter((r) => r.kind === 'tca')
        .map((r) => r.runId)
        .sort(),
    ).toEqual(saved.document.result.inputManifest.tcaInputs.map((r) => r.runId).sort())
    expect(await fixture.counts()).toEqual(before)
  })
  it('워크플로 packet의 요청자 없는 권리 검사는 닫힌 상태로 실패합니다', async () => {
    await expect(
      uow.readSnapshot(async (tx) => {
        const packet = await tx.enterpriseReviews.getFixed(
          fixture.input.scope,
          'decision',
          saved.id,
        )
        if (!packet) throw new Error('고정 packet 없음')
        await tx.enterpriseReviews.requireSourceUses(
          packet,
          ['read'],
          fixture.f.context.now.toISOString(),
        )
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
  it('고정 fingerprint와 자료 모드 불일치는 보고를 반환하지 않습니다', async () => {
    expect((await read('0'.repeat(64))).status).toBe(409)
    expect((await read(saved.document.fingerprint, 'customer')).status).toBe(404)
  })
  it('워크플로 선택 기록은 selected로 조회하고 고정 비교를 승인이나 실현 절감으로 바꾸지 않습니다', async () => {
    const f = fixture.f
    await f.decisions.record(f.context, {
      scope: fixture.input.scope,
      caseId: fixture.input.caseId,
      expectedCaseRevisionId: saved.caseRevisionId,
      evaluationRunId: saved.id,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'select',
      selectedAlternativeRevisionId:
        saved.document.result.inputManifest.caseInput.baselineAlternativeRevisionId,
      logicalCommandId: 'workflow-report-selection',
      reason: '합성 시연 고정 비교의 조건부 선택입니다.',
      conditions: ['부분 원가와 품질 미확인을 추가 검증합니다.'],
    })
    await uow.readSnapshot(async (tx) => {
      const packet = await tx.enterpriseReviews.getFixed(fixture.input.scope, 'decision', saved.id)
      expect(packet?.status).toBe('selected')
      expect(packet?.document).toEqual(saved.document)
    })
    const before = await fixture.counts()
    expect((await read()).status).toBe(200)
    expect(await fixture.counts()).toEqual(before)
  })
  it('모델 운영 근거의 읽기권이 남아도 내부 보고권 거부는 보고를 차단합니다', async () => {
    const f = fixture.f
    const rights = f.planning.privateRights
    const reviewer = new ReviewEnterpriseSourceRights({
      uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    const context = { scope: 'organization' as const, ...fixture.input.scope }
    const denied = await reviewer.execute(
      f.context.actor,
      context,
      f.planning.privateSource.source.id,
      { ...rights, permissions: { ...rights.permissions, internal_report: 'denied' } },
      { revisionId: rights.id, generation: 1 },
    )
    const before = await fixture.counts()
    expect((await read()).status).toBe(403)
    expect(await fixture.counts()).toEqual(before)
    await reviewer.execute(f.context.actor, context, f.planning.privateSource.source.id, rights, {
      revisionId: denied.id,
      generation: 2,
    })
    expect((await read()).status).toBe(200)
  })
  it('처리권만 회수해도 기존 보고는 유지하고 읽기권 회수 뒤 전체 보고는 차단합니다', async () => {
    const f = fixture.f
    const plan = preparePublishedPublicEconomicSources().find(
      (p) => p.revisionId === 'gemini-api-2026-10-11',
    )!
    const source = f.planning.publicSources.find((p) => p.revisionId === plan.revisionId)!
    const reviewer = new ReviewEnterpriseSourceRights({
      uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    const deniedProcess = await reviewer.execute(
      f.context.actor,
      { scope: 'public' },
      source.source.source.id,
      { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
      { revisionId: source.rights.id, generation: 1 },
    )
    const before = await fixture.counts()
    expect((await read()).status).toBe(200)
    await expect(
      uow.readSnapshot(async (tx) => {
        const packet = await tx.enterpriseReviews.getFixed(
          fixture.input.scope,
          'decision',
          saved.id,
        )
        if (!packet) throw new Error('고정 packet 없음')
        await tx.enterpriseReviews.requireSourceUses(
          packet,
          ['read', 'process'],
          f.context.now.toISOString(),
          f.context,
        )
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await fixture.counts()).toEqual(before)
    const original = uow.readSnapshot.bind(uow)
    let snapshots = 0
    let revoked: Awaited<ReturnType<typeof fixture.counts>> | null = null
    const freshRead: typeof uow.readSnapshot = async (work) => {
      const snapshot = ++snapshots
      const result = await original(work)
      if (snapshot === 1) {
        await reviewer.execute(
          f.context.actor,
          { scope: 'public' },
          source.source.source.id,
          {
            ...plan.rights,
            permissions: { ...plan.rights.permissions, read: 'denied', process: 'denied' },
          },
          { revisionId: deniedProcess.id, generation: 2 },
        )
        revoked = await fixture.counts()
      }
      return result
    }
    const spy = vi.spyOn(uow, 'readSnapshot').mockImplementation(freshRead)
    try {
      expect((await read()).status).toBe(403)
      expect(snapshots).toBe(2)
      expect(await fixture.counts()).toEqual(revoked)
    } finally {
      spy.mockRestore()
    }
  })
})
