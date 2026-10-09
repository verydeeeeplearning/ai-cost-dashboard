import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import { fixedEvidenceRevision } from './enterprise-evidence'
import { randomUUID } from 'node:crypto'
import { valueOrThrow } from '@/application/errors'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import {
  WorkloadMappings,
  recordWorkloadMappingAudit,
} from '@/application/enterprise/use-cases/workload-mappings'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { DrizzleWorkloadMappingUnitOfWork } from '@/infrastructure/db/enterprise-workload-mapping-unit-of-work'
import { createProjectApiRoutes } from '@/infrastructure/http/routes/project-api'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import type { ProjectDto, SaveResultDto } from '@/application/platform/dtos/projects'
import type { EnterpriseInvestmentApiDependencies } from '@/infrastructure/http/routes/enterprise-investments-api'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { HTTP_INPUT } from './project-http'
import { callRoute } from './http'
import { operatingRecordFixture, operatingPeriod } from './enterprise-operations-fixtures'
import {
  crossContext,
  crossScope,
  type createUiServerFixture,
} from './enterprise-ui-server-fixture'
/** 같은 전용 DB의 production handler/UoW에만 합성 고정 참조를 만든다. */
export async function seedUiFinal(
  f: Omit<Awaited<ReturnType<typeof createUiServerFixture>>, 'dataDirectory'>,
  deps: EnterpriseInvestmentApiDependencies,
  cost: Awaited<ReturnType<typeof f.seedLedger>>,
): Promise<
  Omit<
    ServerWorkspaceBootstrap,
    keyof import('@/application/enterprise/dtos/synthetic-server').SyntheticServerBootstrap
  >
> {
  const operatingService = await new BusinessServices(deps).create(crossContext, {
    scope: crossScope,
    fields: {
      name: '월간 합성 문의 업무',
      purpose: '운영·수요·재투입 가정 검토',
      ownerRole: 'operator',
      consumerScope: '합성 조직',
      organizationalUnitId: null,
      effectivePeriod: operatingPeriod,
    },
  })
  const mappingApplicability = fixedEvidenceRevision({
    ...f.applicability,
    id: randomUUID(),
    entityId: randomUUID(),
    parentRevisionId: null,
    revisionNo: 1,
    target: {
      type: 'business_service' as const,
      entityId: operatingService.service.id,
      revisionId: operatingService.revision.id,
    },
    reason: '같은 합성 문의 업무의 선언한 수량 매핑 근거',
  })
  await f.unitOfWork.run((tx) => tx.evidence.insertApplicability(mappingApplicability))
  const mappingEvidence = [
    {
      ...crossScope,
      scope: 'organization' as const,
      dataType: 'telemetry' as const,
      revisionId: f.evidence.id,
      applicabilityRevisionId: mappingApplicability.id,
    },
  ]
  const record = operatingRecordFixture(),
    { scope: unusedModel, ...model } = record.model,
    { scope: unusedAssisted, ...assisted } = record.assisted
  void unusedModel
  void unusedAssisted
  const publishedApi = release.deploymentOptions.find((option) => option.id === 'closed-api-basic')
  if (!publishedApi || !('pricing' in publishedApi) || !publishedApi.pricing)
    throw new Error('고정 API 단가 없음')
  const operatingPriceReference = {
    releaseId: release.releaseId,
    asOf: release.priceAsOf,
    sourceRef: publishedApi.pricing.sourceRef,
    verification: release.verification,
  }
  const operatingFields = {
    kind: 'operating_model' as const,
    name: record.name,
    serviceId: operatingService.service.id,
    serviceRevisionId: operatingService.revision.id,
    model,
    assisted,
    pricing: {
      inputPricePerMillion: { amount: publishedApi.pricing.inputPerMillion, currency: 'USD' },
      outputPricePerMillion: { amount: publishedApi.pricing.outputPerMillion, currency: 'USD' },
      humanPricePerMinute: { amount: '0.4', currency: 'USD' },
      additionalCost: { amount: '10', currency: 'USD' },
    },
    laborDatasetRevisionId: null,
    evidenceRefs: [],
  }
  const definitionFields = {
    status: 'complete' as const,
    outcomeKind: 'completion' as const,
    outcomeUnit: '처리완료',
    unit: 'item' as const,
    period: operatingPeriod,
    populationId: 'monthly-inquiries',
    deduplicationRule: 'outcome_id' as const,
    completionRule: '완료 상태의 고유 문의',
    qualityRule: null,
    sloRule: null,
    maxAttempts: 2,
    reworkDeadline: operatingPeriod.end,
    humanReviewPolicy: '완료 검수',
    failurePolicy: '실패 제외',
  }
  valueOrThrow(
    await new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(f.database.db),
      parser: new BundledReferenceReleaseParser(),
      hasher: deps.hasher,
    }).execute({ releaseDocument: release, catalogDocument: catalog, isDefault: true }),
  )
  const projectUow = new DrizzleUnitOfWork(f.database.db),
    handlers = createProjectApiRoutes({
      ...deps,
      unitOfWork: projectUow,
      idempotency: { store: deps.idempotency!.store, hasher: deps.hasher, unitOfWork: projectUow },
      parser: new ScenarioInputParserAdapter(),
      timer: { nowMs: () => 0 },
      csv: new CsvResultExporter(),
      json: new JsonResultExporter(),
    })
  const send = (path: string, body: unknown) =>
    new Request(`http://127.0.0.1:3188${path}`, {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:3188',
        Authorization: 'Bearer synthetic-session',
        'Content-Type': 'application/json',
        'Idempotency-Key': randomUUID(),
      },
      body: JSON.stringify(body),
    })
  const created = await callRoute(
    handlers.D2,
    send('/api/projects', {
      organizationId: crossScope.organizationId,
      name: '작업량 고정 원천',
      defaultCurrency: 'USD',
    }),
  )
  if (created.status !== 201) throw new Error(`합성 프로젝트 ${JSON.stringify(created)}`)
  const project = created.body as ProjectDto
  const saved = await callRoute(
    handlers.D8,
    send(`/api/projects/${project.id}/scenarios`, {
      name: '공개 고정 기준의 합성 작업량',
      input: HTTP_INPUT,
    }),
    { projectId: project.id },
  )
  if (saved.status !== 201) throw new Error(`합성 시나리오 ${JSON.stringify(saved)}`)
  const scenario = saved.body as SaveResultDto
  const mappingUow = new DrizzleWorkloadMappingUnitOfWork(f.database.db, () =>
    crossContext.now.toISOString(),
  )
  const workloadSource = await new WorkloadMappings({
    ...deps,
    unitOfWork: mappingUow,
    audit: recordWorkloadMappingAudit,
  }).scenarioSource(crossContext, crossScope, project.id, scenario.revision.id)
  const target = {
    type: 'service' as const,
    serviceId: operatingService.service.id,
    serviceRevisionId: operatingService.revision.id,
  }
  const decisionFields = {
    name: '합성 운영 도입 검토',
    purpose: '완전 비용과 품질 확인 전 가정 비교',
    decisionType: 'operating_model' as const,
    ownerRole: '운영',
    targets: [target],
    period: operatingPeriod,
    currency: 'KRW',
    costBasis: 'period_cost' as const,
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
    deadline: null,
    reviewPolicyRevisionId: null,
    constraints: [],
    baselineKey: 'baseline',
    candidates: ['baseline', 'api'].map((key) => ({
      key,
      name: key === 'baseline' ? '기존 운영' : '보조 API',
      changeType: 'api' as const,
      period: operatingPeriod,
      costCoverage: 'unknown' as const,
      missingCostFields: ['boundary'],
      qualityRatio: null,
      outcome: { status: 'unknown' as const, reasonCode: 'OUTCOME_UNCONFIRMED' },
      components: [
        { target, execution: null, period: operatingPeriod, humanMinutes: '40', costLines: [] },
      ],
      assumptions: [],
      evidence: [],
    })),
  }
  const commands = new EnterpriseDecisions(deps),
    decision = await commands.create(crossContext, {
      scope: crossScope,
      logicalCommandId: randomUUID(),
      fields: decisionFields,
    })
  const command = {
      scope: crossScope,
      caseId: decision.decisionCase.id,
      expectedCaseRevisionId: decision.revision.id,
    },
    preview = await commands.preview(crossContext, command),
    evaluation = await commands.freeze(crossContext, {
      ...command,
      previewFingerprint: preview.previewFingerprint,
      logicalCommandId: randomUUID(),
    })
  const choice = {
    id: randomUUID(),
    caseRevisionId: decision.revision.id,
    alternativeRevisionId: decision.alternatives[1]!.id,
    evaluationRunId: evaluation.id,
    evaluationFingerprint: evaluation.document.fingerprint,
    startsAt: operatingPeriod.start,
    readyAt: operatingPeriod.start,
    scale: '1',
    laborRoleId: 'operator',
    required: false,
    dependsOnChoiceIds: [],
    exclusiveGroupId: null,
    resourceUsageRevisionIds: [],
  }
  return {
    ledgerDraft: {
      boundary: {
        target: cost.boundary.target,
        period: cost.boundary.period,
        reportingCurrency: 'KRW',
        recognitionBasis: 'period_cost',
        taxonomyVersion: 'tca-taxonomy/1',
        taxPolicy: 'exclude',
        fxPolicyRevisionId: null,
        allocationPolicyRevisionId: null,
        categoryScope: TCA_CATEGORIES.map((categoryId) => ({
          categoryId,
          status: 'included',
          reason: null,
          ownerRole: 'finance',
        })),
        expectedInputs: [{ key: 'manual-api-assumption', categoryId: 'model_api', required: true }],
      },
      lines: [
        {
          sourceLineKey: 'manual-api-assumption',
          categoryId: 'model_api',
          legacyComponent: 'compute',
          tags: [],
          chargeType: 'charge',
          originalAmount: { status: 'calculated', value: { amount: '5000000', currency: 'KRW' } },
          fx: null,
          quantity: null,
          rate: null,
          rateUnitQuantity: null,
          servicePeriod: cost.boundary.period,
          cashDate: null,
          recognitionPolicy: 'as_reported',
          recurrence: 'recurring',
          inclusion: 'separate',
          scope: { kind: 'unallocated' },
          ownerRole: 'finance',
          taxRecoverable: null,
          evidence: [],
          assumptions: ['합성 문의 API 월간 비용 가정'],
          includedInLineKey: null,
        },
      ],
    },
    operatingService,
    operatingFields,
    operatingPriceReference,
    definitionFields,
    projectId: project.id,
    scenarioRevisionId: scenario.revision.id,
    workloadSource,
    mappingEvidence,
    decisionFields,
    decision,
    resourceFields: {
      name: '합성 공유 GPU',
      lifecycle: 'planned',
      kind: 'gpu',
      period: operatingPeriod,
      unit: 'gpu_hour',
      populationId: 'synthetic-support',
      capacity: null,
      currency: 'KRW',
      costLines: [],
    },
    contractFields: {
      name: '합성 공급 조건',
      counterparty: '합성 공급자',
      status: 'hypothesis',
      currency: 'KRW',
      effectivePeriod: operatingPeriod,
      publicPriceReleaseId: release.releaseId,
      executedAt: null,
      renewalNoticeAt: null,
      renewalNoticeTimeZone: null,
      termination: 'unknown',
      recognitionPolicyRevisionId: null,
      paymentEvents: [],
      evidence: [
        {
          scope: 'public',
          dataType: 'official_price',
          revisionId: release.releaseId,
          applicabilityRevisionId: release.releaseId,
        },
      ],
    },
    portfolioFields: {
      name: '합성 투자 조합',
      purpose: '가정 선택과 승인을 구분',
      period: operatingPeriod,
      currency: 'KRW',
      baselineRevisionId: null,
      choices: [choice],
      selectedChoiceIds: [choice.id],
      resourcePoolRevisionIds: [],
      constraints: [],
    },
  }
}
