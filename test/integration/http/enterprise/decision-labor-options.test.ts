import { afterAll, beforeAll, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'
import { createDecisionAnalysisJobRoutes } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { callRoute } from '../../../support/http'
import { MOEL_LABOR_REVISION_ID } from '@/infrastructure/enterprise/moel-published-labor-reference'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import type { DecisionLaborOptions } from '@/application/enterprise/dtos/decision-labor-options'

let fixture: Awaited<ReturnType<typeof createDecisionModelWorkflowFixture>>
let target: string
let followupId: string
let routes: ReturnType<typeof createDecisionAnalysisJobRoutes>
let options: DecisionLaborOptions
beforeAll(async () => {
  fixture = await createDecisionModelWorkflowFixture()
  target = (await fixture.workflow.execute(fixture.f.context, fixture.input, fixture.f.clock)).id
  routes = createDecisionAnalysisJobRoutes(fixture.f.deps)
}, 60000)
afterAll(async () => {
  await fixture?.f.close()
})
const params = () => ({
  organizationId: fixture.input.scope.organizationId,
  caseId: fixture.input.caseId,
})
const path = () =>
  `/api/organizations/${params().organizationId}/enterprise/decision-cases/${params().caseId}/analysis-models`
const read = (id = target, query = '') =>
  callRoute(
    routes.analysisModelOptions,
    fixture.f.f.request(`${path()}?dataMode=demo&evaluationRunId=${id}${query}`, 'GET'),
    params(),
  )

it('원천 숫자를 요구하지 않고 고정 모델의 역할과 공개 임금 후보를 읽기 전용으로 반환한다', async () => {
  const before = await fixture.counts()
  const result = await read()
  expect(result.status).toBe(200)
  options = result.body as DecisionLaborOptions
  if (!options.selection) throw new Error('선택 조건 없음')
  expect(options.context.evaluationRunId).toBe(target)
  expect(options.selection.evaluationRunId).toBe(target)
  expect(options.selection.alternatives).toEqual(
    fixture.f.planning.sensitivityModel.selection.alternatives,
  )
  expect(options.references).toHaveLength(1)
  expect(options.references[0]).toMatchObject({
    monthlyWage: '4205000',
    monthlyHours: '153.8',
    employerBurden: 'excluded',
    workerPopulation: '상용근로자와 임시일용근로자의 가중평균; 기타종사자 제외',
  })
  expect(options.alternatives.some((row) => row.roleId !== null)).toBe(true)
  expect((await read()).body).toEqual(options)
  expect(await fixture.counts()).toEqual(before)
})

it('이미 고정한 모델은 선택 입력을 반환하지 않고 query 중복을 거부한다', async () => {
  const fixed = await read(fixture.input.evaluationRunId)
  expect(fixed.status).toBe(200)
  expect(fixed.body).toMatchObject({ selection: null, reasonCodes: ['MODEL_ALREADY_FIXED'] })
  expect((await read(target, '&evaluationRunId=' + target)).status).toBe(400)
})

it('선택한 통계와 적용 이유만 더해 새 모델을 고정하고 같은 명령을 재전송한다', async () => {
  if (!options.selection) throw new Error('선택 조건 없음')
  const reference = options.references[0]!
  const alternative = options.alternatives.find((row) => !row.isBaseline && row.roleId)!
  const selection = {
    ...options.selection,
    laborSelections: [
      {
        alternativeRevisionId: alternative.alternativeRevisionId,
        roleId: alternative.roleId,
        reference: reference.reference,
        population: reference.population,
        timeBasis: 'worked',
        reason: '전체 직무 평균을 합성 검토 역할의 임금 추정에 적용합니다.',
      },
    ],
  }
  const { scope, caseId, ...body } = selection
  expect(caseId).toBe(fixture.input.caseId)
  const key = randomUUID()
  const request = () =>
    callRoute(
      routes.analysisModelFix,
      fixture.f.f.request(path(), 'POST', { ...body, dataMode: scope.dataMode }, key),
      params(),
    )
  const first = await request()
  expect(first.status).toBe(201)
  const before = await fixture.counts()
  expect((await request()).body).toEqual(first.body)
  expect(await fixture.counts()).toEqual(before)
  expect((await read()).body).toMatchObject({
    selection: null,
    reasonCodes: ['MODEL_ALREADY_FIXED'],
  })
  const model = await fixture.f.hydrator.readFixed(fixture.f.context, {
    ...fixture.f.bootstrap,
    evaluationRunId: target,
  })
  expect(model?.version).toBe(2)
  expect(model?.selection.laborSelections?.[0]?.reason).toBe(selection.laborSelections[0]!.reason)
  if (!model) throw new Error('고정 모델 없음')
  const next = {
    ...fixture.input,
    evaluationRunId: target,
    modelSourceManifestHash: model.sourceManifestHash,
  }
  const projection = await fixture.writer.preview(fixture.f.context, next)
  const followup = await fixture.workflow.execute(
    fixture.f.context,
    {
      ...next,
      expectedProjectionHash: projection.projectionHash,
      logicalCommandId: 'labor-options-followup',
    },
    fixture.f.clock,
  )
  followupId = followup.id
  expect(followup.document.result.fullTcaRanking).toBeNull()
  expect(
    followup.document.result.alternativeResults.some((row) =>
      row.completeness.missingFields.includes('employerBurden'),
    ),
  ).toBe(true)
  expect(await fixture.f.hydrator.readFixed(fixture.f.context, fixture.f.bootstrap)).toEqual(
    fixture.f.planning.sensitivityModel,
  )
})

it('다른 조직과 안건의 평가를 읽을 수 없으며 조회로 추가 저장하지 않는다', async () => {
  const before = await fixture.counts()
  const other = randomUUID()
  const result = await callRoute(
    routes.analysisModelOptions,
    fixture.f.f.request(
      `/api/organizations/${other}/enterprise/decision-cases/${fixture.input.caseId}/analysis-models?dataMode=demo&evaluationRunId=${target}`,
      'GET',
    ),
    { ...params(), organizationId: other },
  )
  expect(result.status).toBe(404)
  const otherCase = await callRoute(
    routes.analysisModelOptions,
    fixture.f.f.request(
      `/api/organizations/${params().organizationId}/enterprise/decision-cases/${other}/analysis-models?dataMode=demo&evaluationRunId=${target}`,
      'GET',
    ),
    { ...params(), caseId: other },
  )
  expect(otherCase.status).toBe(404)
  expect(await fixture.counts()).toEqual(before)
})

it('처리권 회수 후 새 후보 금액을 제공하지 않고 기존 평가와 모델은 읽는다', async () => {
  const { f } = fixture
  expect((await read(followupId)).body).toMatchObject({
    references: [expect.objectContaining({ monthlyWage: '4205000' })],
  })
  const source = f.planning.publicSources.find((p) => p.revisionId === MOEL_LABOR_REVISION_ID)!
  const plan = preparePublishedPublicEconomicSources().find(
    (p) => p.revisionId === MOEL_LABOR_REVISION_ID,
  )!
  await new ReviewEnterpriseSourceRights({
    uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
    clock: f.clock,
    ids: f.deps.ids,
    hasher: f.deps.hasher,
  }).execute(
    f.context.actor,
    { scope: 'public' },
    source.source.source.id,
    { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
    { revisionId: source.rights.id, generation: 1 },
  )
  const result = await read(followupId)
  expect(result.status).toBe(200)
  expect(result.body).toMatchObject({ selection: null, references: [] })
  expect(result.body).toHaveProperty(
    'reasonCodes',
    expect.arrayContaining(['CURRENT_PROCESS_PERMISSION_REQUIRED', 'PUBLIC_LABOR_UNAVAILABLE']),
  )
  expect((await read()).status).toBe(200)
})
