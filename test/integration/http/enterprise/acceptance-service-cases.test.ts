import { afterEach, describe, expect, it } from 'vitest'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
import { recordEvidence } from '../../../support/enterprise-acceptance/record-evidence'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
  DecisionPreviewDto,
} from '@/application/enterprise/dtos/decisions'
import type { DecisionEvaluationViewDto } from '@/application/enterprise/dtos/decision-commands'
import { digest } from '../../../support/enterprise-acceptance/numeric-oracles'

let f: Awaited<ReturnType<typeof createInvestmentFixture>> | undefined
afterEach(async () => f?.database.close())
describe('V4 한 서비스의 독립 도입·대체·갱신 안건과 미입력', () => {
  it('[EE-FLOW-01 EE-FLOW-02 EE-FLOW-04 EE-FLOW-05]세 안건을 따로 저장·고정·조회하고 기준안 누락을 새 기준안으로 채우지 않는다', async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    const fixture = f
    const routes = createEnterpriseDecisionRoutes({
      ...f.dependencies,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
      requestNow: () => new Date(fixture.time),
    })
    const path = '/api/organizations/' + ORG_ID + '/enterprise/decision-cases'
    const target = {
      type: 'service' as const,
      serviceId: f.service.service.id,
      serviceRevisionId: f.service.revision.id,
    }
    const fields = (
      name: string,
      decisionType: DecisionCaseFieldsDto['decisionType'],
    ): DecisionCaseFieldsDto => ({
      name,
      purpose: '같은 서비스의 개별 검토',
      decisionType,
      ownerRole: '운영',
      targets: [target],
      period: fixture.period,
      currency: 'KRW',
      costBasis: 'period_cost',
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      costBoundaryRevisionId: null,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'baseline',
      candidates: ['baseline', 'new'].map((key) => ({
        key,
        name: key,
        changeType: 'api',
        period: fixture.period,
        costCoverage: 'unknown',
        missingCostFields: ['costBoundary', 'trainingCost'],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
        components: [
          { target, execution: null, period: fixture.period, humanMinutes: null, costLines: [] },
        ],
        assumptions: [
          { field: 'all', statement: '합성 부분 초안입니다. 전체 비용·실현 성과는 미확인입니다.' },
        ],
        evidence: [],
      })),
    })
    const historical: {
      view: DecisionCaseViewDto
      run: DecisionEvaluationViewDto
      fields: DecisionCaseFieldsDto
    }[] = []
    for (const [name, type] of [
      ['도입', 'operating_model'],
      ['대체', 'provider'],
      ['갱신', 'contract'],
    ] as const) {
      const input = fields(name, type)
      const created = await callRoute(
        routes.casesCreate,
        fixture.request(path, 'POST', { dataMode: 'demo', ...input }),
        { organizationId: ORG_ID },
      )
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      const view = created.body as DecisionCaseViewDto,
        params = { organizationId: ORG_ID, caseId: view.decisionCase.id }
      expect(view.revision.targets).toEqual([expect.objectContaining(target)])
      const preview = await callRoute(
        routes.decisionPreview,
        fixture.request(path + '/' + view.decisionCase.id + '/evaluations/preview', 'POST', {
          dataMode: 'demo',
          expectedCaseRevisionId: view.revision.id,
        }),
        params,
      )
      expect(preview.status, JSON.stringify(preview.body)).toBe(200)
      const document = (preview.body as DecisionPreviewDto).document
      expect(document.result.completeness).toBe('partial')
      expect(document.result.alternativeResults.every((row) => !row.claimEligibility.fullTca)).toBe(
        true,
      )
      expect(document.inputManifestHash).toBe(digest(document.result.inputManifest))
      const frozen = await callRoute(
        routes.decisionFreeze,
        fixture.request(path + '/' + view.decisionCase.id + '/evaluations', 'POST', {
          dataMode: 'demo',
          expectedCaseRevisionId: view.revision.id,
          previewFingerprint: document.fingerprint,
        }),
        params,
      )
      expect(frozen.status, JSON.stringify(frozen.body)).toBe(201)
      historical.push({ view, run: frozen.body as DecisionEvaluationViewDto, fields: input })
    }
    const raw = async () =>
      (
        await fixture.database.client.query(
          'select id,payload::text,fingerprint from enterprise_decision_evaluations where id=any($1::uuid[]) order by id',
          [historical.map((row) => row.run.id)],
        )
      ).rows
    const before = await raw(),
      first = historical[0]!
    const revised = await callRoute(
      routes.caseRevise,
      fixture.request(path + '/' + first.view.decisionCase.id + '/revisions', 'POST', {
        dataMode: 'demo',
        expectedRevisionId: first.view.revision.id,
        expectedGeneration: 1,
        ...first.fields,
        name: '도입 입력 정정',
      }),
      { organizationId: ORG_ID, caseId: first.view.decisionCase.id },
    )
    expect(revised.status, JSON.stringify(revised.body)).toBe(201)
    for (const row of historical) {
      const read = await callRoute(
        routes.decisionEvaluationRead,
        fixture.request(
          path + '/' + row.view.decisionCase.id + '/evaluations/' + row.run.id + '?dataMode=demo',
        ),
        { organizationId: ORG_ID, caseId: row.view.decisionCase.id, evaluationRunId: row.run.id },
      )
      expect(read.status, JSON.stringify(read.body)).toBe(200)
      expect(read.body).toEqual(row.run)
    }
    const absent = await callRoute(
      routes.casesCreate,
      fixture.request(path, 'POST', {
        dataMode: 'demo',
        ...fields('기준안 누락', 'operating_model'),
        baselineKey: 'absent-not-in-candidates',
      }),
      { organizationId: ORG_ID },
    )
    expect(absent.status, JSON.stringify(absent.body)).toBe(201)
    const incomplete = absent.body as DecisionCaseViewDto
    expect(incomplete.revision.state).toBe('draft')
    expect(incomplete.revision.baselineAlternativeRevisionId).toBeNull()
    expect(incomplete.alternatives.map((candidate) => candidate.name)).toEqual(['baseline', 'new'])
    expect(incomplete.revision.alternativeRevisionIds).toEqual(
      incomplete.alternatives.map((candidate) => candidate.id),
    )
    expect(incomplete.readiness).toMatchObject({
      status: 'undetermined',
      reasonCode: 'BASELINE_MISSING',
      baselineAlternativeRevisionId: null,
      fixedEvaluation: { status: 'blocked', reasonCode: 'BASELINE_MISSING' },
    })
    const revisited = await callRoute(
      routes.caseRead,
      fixture.request(path + '/' + incomplete.decisionCase.id + '?dataMode=demo'),
      { organizationId: ORG_ID, caseId: incomplete.decisionCase.id },
    )
    expect(revisited.status).toBe(200)
    expect(revisited.body).toEqual(incomplete)
    const blocked = await callRoute(
      routes.decisionFreeze,
      fixture.request(path + '/' + incomplete.decisionCase.id + '/evaluations', 'POST', {
        dataMode: 'demo',
        expectedCaseRevisionId: incomplete.revision.id,
        previewFingerprint: historical[0]!.run.document.fingerprint,
      }),
      { organizationId: ORG_ID, caseId: incomplete.decisionCase.id },
    )
    expect(blocked.status, JSON.stringify(blocked.body)).toBe(409)
    expect(blocked.body).toMatchObject({
      code: 'VALIDATION_REQUIRED',
      details: {
        readiness: { reasonCode: 'BASELINE_MISSING', fixedEvaluation: { status: 'blocked' } },
      },
    })
    const externalBaseline = await callRoute(
      routes.casesCreate,
      fixture.request(path, 'POST', {
        dataMode: 'demo',
        ...fields('외부 고정 기준안', 'operating_model'),
        baselineKey: historical[0]!.view.alternatives[0]!.id,
      }),
      { organizationId: ORG_ID },
    )
    expect(externalBaseline.status).toBe(422)
    expect(await raw()).toEqual(before)
    await recordEvidence('three-cases', { historical, revised, absent, before, after: await raw() })
  }, 60_000)
})
