import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import type { DecisionCandidateInputDto } from '@/application/enterprise/dtos/decisions'
import { PlatformError, type PlatformErrorCode } from '@/application/platform/platform-errors'
import { ERROR_RESPONSES } from '@/infrastructure/http/responses'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseDecisionApiDependencies } from '@/infrastructure/http/routes/enterprise-decisions-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import {
  createBillingApiRoutes,
  type BillingApiDependencies,
} from '@/infrastructure/http/routes/billing-api'
import { createBillingProductionRoutes } from '@/infrastructure/http/routes/enterprise-billing-scope-api'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import type { EnterpriseTcaApiDependencies } from '@/infrastructure/http/routes/enterprise-tca-api'
import { createEnterpriseServiceOutcomeRoutes } from '@/infrastructure/http/routes/enterprise-service-outcomes-api'
import type { RouteHandler } from '@/infrastructure/http/route'
import type { createPresentationBillingDependencies } from '@/infrastructure/db/presentation-billing-dependencies'
import { outcomeDefinitionRevisionSchema } from '@/infrastructure/persistence/enterprise-measurement-schema'
import {
  billingAdmissionSchema,
  billingMappingRevisionSchema,
} from '@/infrastructure/persistence/billing-scope-mapping-schema'
import type { BillingScopeComparisonDto } from '@/application/enterprise/dtos/billing-scope-comparison'
import { presentationTcaLedgerViewSchema } from './presentation-tca-seed'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationDecision } from './presentation-decision-seed'
import type { createPresentationBillingInputs } from './presentation-billing-inputs'

function responseFailure(value: unknown, label: string): never {
  const error = z.object({ code: z.string() }).safeParse(value)
  const code =
    error.success && Object.hasOwn(ERROR_RESPONSES, error.data.code)
      ? (error.data.code as PlatformErrorCode)
      : 'INTERNAL_ERROR'
  throw new PlatformError(code, `${label}: ${code}.`)
}

/** 혼합 원문을 거부하고 선택한 청구 표현만 기존 확정·원장 생성 경로로 처리합니다. */
export async function seedPresentationBillingCase(
  deps: EnterpriseDecisionApiDependencies & Pick<EnterpriseTcaApiDependencies, 'currentAccess'>,
  billingDeps: ReturnType<typeof createPresentationBillingDependencies>,
  platformDeps: BillingApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly bundle: Awaited<ReturnType<typeof createPresentationBillingInputs>>
  },
) {
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const organizationId = input.organizationId.toLowerCase()
  const service = input.services.find((item) => item.key === 'U09')
  if (!service) throw new PlatformError('NOT_FOUND')
  const { bundle } = input
  const fixture = billingDeps.fixtureReader.get(bundle.fixtureId)
  if (
    (await billingDeps.hasher.sha256HexOfBytes(new TextEncoder().encode(bundle.invoiceCsv))) !==
    fixture.rawBytesHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const base = `/api/organizations/${organizationId}/enterprise`
  const target = {
    type: 'service' as const,
    serviceId: service.entityId,
    serviceRevisionId: service.revisionId,
  }
  const populationId = `${input.sessionId}:U09:billing:2026-09`
  const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
    ...input,
    key: 'CS-G06:raw-input',
    title: '품질 보고서의 비용 표현 검토',
    unit: 'USD',
    population: populationId,
    boundary: canonicalJson({
      mixedCsv: bundle.mixedCsv,
      selectedCsv: bundle.invoiceCsv,
      selection: 'invoiced_cost',
      reason: '같은 사건의 사용 추정과 청구를 합산하지 않고 청구 표현만 선택합니다.',
    }),
    target: {
      type: 'business_service',
      entityId: service.entityId,
      revisionId: service.revisionId,
    },
  })
  const billing = createBillingApiRoutes(platformDeps)
  const post = async (
    handler: RouteHandler,
    path: string,
    params: Record<string, string>,
    body: unknown,
    kind: string,
  ) => {
    const endpoint = new URL(path, input.origin)
    const response = await handler(
      new Request(endpoint, {
        method: 'POST',
        headers: {
          Origin: endpoint.origin,
          Authorization: 'Bearer presentation-local-seed',
          'Content-Type': 'application/json',
          'Idempotency-Key': await commands.stable(kind, 'CS-G06'),
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve(params) },
    )
    return { response, value: (await response.json()) as unknown }
  }
  const rejected = await post(
    billing.M5,
    `/api/organizations/${organizationId}/billing/imports`,
    { organizationId },
    {
      provider: fixture.provider,
      fileName: '품질-보고서-비용-표현.csv',
      content: bundle.mixedCsv,
    },
    'billing-mixed-preview',
  )
  const invalid = z
    .object({
      code: z.literal('INVALID_IMPORT'),
      fieldErrors: z.array(z.object({ code: z.string() })),
    })
    .parse(rejected.value)
  if (
    rejected.response.status !== 422 ||
    !invalid.fieldErrors.some((row) => row.code === 'FILE_MIXED_COST_KIND')
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const rejectedMixedInput = {
    code: invalid.code,
    fieldCodes: invalid.fieldErrors.map((row) => row.code),
  }
  const routes = createBillingProductionRoutes(billingDeps)
  const imported = z
    .object({
      import: z.object({ id: z.uuid(), fileHash: z.string() }),
      admission: billingAdmissionSchema,
    })
    .parse(
      await routes
        .demoImport(
          new Request(`${input.origin}${base}/billing-demo-imports`, {
            method: 'POST',
            headers: {
              Origin: new URL(input.origin).origin,
              Authorization: 'Bearer presentation-local-seed',
              'Content-Type': 'application/json',
              'Idempotency-Key': await commands.stable('billing-selected-preview', 'CS-G06'),
            },
            body: JSON.stringify({ fixtureId: bundle.fixtureId }),
          }),
          { params: Promise.resolve({ organizationId }) },
        )
        .then(async (response) => {
          const value: unknown = await response.json()
          if (!response.ok) responseFailure(value, '선택한 청구 원문을 준비하지 못했습니다')
          return value
        }),
    )
  const definition = outcomeDefinitionRevisionSchema.parse(
    await commands.send(
      createEnterpriseServiceOutcomeRoutes(deps).serviceOutcomeSave,
      `${base}/services/${service.entityId}/outcomes`,
      { organizationId, serviceId: service.entityId },
      {
        dataMode: 'demo',
        kind: 'outcome_definition',
        parentRevisionId: null,
        fields: {
          status: 'complete',
          outcomeKind: 'joint_quality_slo',
          outcomeUnit: '검토 완료 보고서',
          unit: 'item',
          period: bundle.period,
          populationId,
          deduplicationRule: 'outcome_id',
          completionRule: '고유 보고서별 검토와 확인을 완료합니다.',
          qualityRule: '검토자가 내용 확인 기준을 통과시킵니다.',
          sloRule: '24시간 내 검토를 마칩니다.',
          maxAttempts: 2,
          reworkDeadline: bundle.period.end,
          humanReviewPolicy: '검토자 확인이 필요합니다.',
          failurePolicy: '미완료·내용 미달·기한 초과를 별도로 기록합니다.',
        },
      },
      'billing-outcome-definition',
      'CS-G06',
    ),
  )
  const planned = presentationTcaLedgerViewSchema.parse(
    await commands.send(
      createEnterpriseTcaLedgerRoutes(deps).tcaLedgerCreate,
      `${base}/tca-ledgers`,
      { organizationId },
      {
        dataMode: 'demo',
        boundary: {
          target,
          period: bundle.period,
          reportingCurrency: 'USD',
          recognitionBasis: 'period_cost',
          taxonomyVersion: 'tca-taxonomy/1',
          taxPolicy: 'exclude',
          fxPolicyRevisionId: null,
          allocationPolicyRevisionId: null,
          categoryScope: TCA_CATEGORIES.map((categoryId) => ({
            categoryId,
            status: categoryId === 'model_api' ? 'included' : 'excluded',
            reason: categoryId === 'model_api' ? null : '공급 사용료만 비교하는 범위입니다.',
            ownerRole: '업무 운영 담당',
          })),
          expectedInputs: [{ key: 'same-event', categoryId: 'model_api', required: true }],
        },
        lines: [
          {
            sourceLineKey: 'same-event',
            categoryId: 'model_api',
            legacyComponent: 'compute',
            tags: [],
            chargeType: 'charge',
            originalAmount: { status: 'calculated', value: { amount: '100', currency: 'USD' } },
            fx: null,
            quantity: null,
            rate: null,
            rateUnitQuantity: null,
            servicePeriod: bundle.period,
            cashDate: null,
            recognitionPolicy: 'as_reported',
            recurrence: 'one_time',
            inclusion: 'separate',
            includedInLineKey: null,
            scope: { kind: 'unallocated' },
            ownerRole: '업무 운영 담당',
            taxRecoverable: null,
            evidence: [source.ref],
            assumptions: ['공급 사용료의 사용 추정이며 전체 TCA·실제 지급과 구분합니다.'],
          },
        ],
      },
      'billing-estimate-ledger',
      'CS-G06',
    ),
  )
  const mapped = z.object({ mappingId: z.uuid(), revision: billingMappingRevisionSchema }).parse(
    await commands.send(
      routes.createMapping,
      `${base}/billing-scope-mappings`,
      { organizationId },
      {
        dataMode: 'demo',
        serviceId: service.entityId,
        serviceRevisionId: service.revisionId,
        planLedgerRevisionId: planned.revision.id,
        boundaryRevisionId: planned.boundary.id,
        definitionRevisionId: definition.id,
        selectedCostLineRevisionIds: [planned.revision.lines[0]!.id],
        admissionIds: [imported.admission.id],
        components: ['charge'],
        rowRules: [
          {
            sourceRecordId: bundle.sourceRecordId,
            economicEventId: 'presentation-same-cost-event',
          },
        ],
        outcomeDatasetRevisionId: null,
        valueRevisionIds: [],
        economicEvaluationRevisionId: null,
      },
      'billing-source-mapping',
      'CS-G06',
    ),
  )
  const confirmed = await post(
    billing.M7,
    `/api/billing/imports/${imported.import.id}/confirm`,
    { importId: imported.import.id },
    {
      fileHash: imported.import.fileHash,
      expectedCurrentImportIds: [],
    },
    'billing-selected-confirm',
  )
  if (!confirmed.response.ok)
    responseFailure(confirmed.value, '선택한 청구 원문을 확정하지 못했습니다')
  const selectedImport = z
    .object({
      import: z.object({ id: z.uuid(), fileHash: z.string(), status: z.literal('confirmed') }),
    })
    .parse(confirmed.value).import
  const response = await routes.comparison(
    new Request(
      `${input.origin}${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${mapped.revision.id}&join=cost_only`,
    ),
    { params: Promise.resolve({ organizationId }) },
  )
  if (!response.ok) responseFailure(await response.json(), '선택한 비용 범위를 비교하지 못했습니다')
  const comparison = (await response.json()) as BillingScopeComparisonDto
  const actualLedger = presentationTcaLedgerViewSchema
    .extend({ materialization: z.unknown() })
    .parse(
      await commands.send(
        routes.billingLedgerMaterialize,
        `${base}/billing-scope-mappings/${mapped.mappingId}/ledger-materializations`,
        { organizationId, mappingId: mapped.mappingId },
        {
          dataMode: 'demo',
          mappingRevisionId: mapped.revision.id,
          mappingHash: mapped.revision.payloadHash,
          admissions: mapped.revision.admissions,
          join: 'cost_only',
          expectedFingerprint: comparison.dataFingerprint,
          ledgerId: null,
          expectedRevisionId: null,
          expectedGeneration: 0,
        },
        'billing-selected-materialize',
        'CS-G06',
      ),
    )
  const candidate = (key: string, name: string, amount: string): DecisionCandidateInputDto => ({
    key,
    name,
    changeType: key === 'baseline' ? 'defer' : 'api',
    period: bundle.period,
    costCoverage: 'direct_only',
    missingCostFields: [],
    qualityRatio: null,
    outcome: { status: 'unknown', reasonCode: 'COST_ONLY_REPRESENTATION_SELECTION' },
    components: [
      {
        target,
        execution: null,
        period: bundle.period,
        humanMinutes: null,
        costLines: [
          {
            economicEventKey: 'same-cost-event',
            sourceLineKey: key,
            recognitionBasis: 'period_cost',
            period: bundle.period,
            inclusion: 'included',
            exclusionReason: null,
            includedInEconomicEventKey: null,
            cost: { status: 'calculated', value: { amount, currency: 'USD' } },
          },
        ],
      },
    ],
    assumptions: [
      {
        field: 'scope',
        statement:
          '같은 사건의 표현을 구분하며 두 금액을 합산하지 않습니다. 공급 사용료의 제한된 비교입니다.',
      },
    ],
    evidence: [
      source.ref,
      {
        scope: 'organization',
        organizationId,
        dataMode: 'demo',
        dataType: 'synthetic_fixture',
        revisionId: imported.admission.evidence.id,
        applicabilityRevisionId: mapped.revision.applicability[0]!.id,
      },
    ],
  })
  const decision = await seedPresentationDecision(deps, {
    ...input,
    key: 'CS-G06',
    fields: {
      name: '같은 비용의 중복 표현',
      purpose: '사용 추정과 청구 표현을 함께 더하지 않고 청구 표현을 선택해 확정합니다.',
      decisionType: 'operating_model',
      ownerRole: '업무 운영 담당',
      targets: [target],
      period: bundle.period,
      currency: 'USD',
      costBasis: 'period_cost',
      outcomeDefinitionRevisionId: definition.id,
      requirementRevisionId: null,
      costBoundaryRevisionId: planned.boundary.id,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'baseline',
      candidates: [
        candidate('baseline', '사용 추정 기준', '100'),
        candidate('selected', '선택한 청구 표현', '110'),
      ],
    },
  })
  return {
    catalogKey: 'CS-G06',
    caseId: decision.decisionCase.id,
    revisionId: decision.revision.id,
    evaluationRunId: decision.evaluation.id,
    source,
    rejectedMixedInput,
    selectedImport,
    admission: imported.admission,
    planned,
    mapping: mapped,
    comparison,
    actualLedger,
  }
}
