import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { DecisionRecord } from '@/domain/enterprise/decision-case'
import type { DecisionExecutionView } from '@/application/enterprise/dtos/decision-execution-plan'
import type { DecisionFollowupView } from '@/application/enterprise/dtos/decision-followup'
import type { createProjectHttpFixture } from './project-http'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createProjectHttpFixture as createFixture } from './project-http'
import { ORG_ID, USER_ID } from './platform-db'
import { callRoute } from './http'
import { syntheticScenario } from './application'
import { registerSupplyChainScenarioFixture } from './registered-supply-chain-scenario-fixture'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { ServiceOutcomes } from '@/application/enterprise/use-cases/service-outcomes'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { ManageDecisionExecution } from '@/application/enterprise/use-cases/manage-decision-execution'
import { ReadDecisionFollowup } from '@/application/enterprise/use-cases/read-decision-followup'
import { resolveRegisteredWorkloadResult } from '@/application/enterprise/registered-workload-result'
import { RegisteredSupplyChainComparisonHydrator } from '@/application/enterprise/registered-supply-chain-hydrator'
import type {
  DecisionCandidateInputDto,
  DecisionCaseFieldsDto,
} from '@/application/enterprise/dtos/decisions'
import type { RegisteredSupplyChainScenario } from '@/application/enterprise/registered-supply-chain-scenarios'
import type { RegisteredSupplyChainObservation } from '@/domain/enterprise/registered-supply-chain-observation'
import type {
  EnterpriseEvidenceCaptureRevision,
  EnterpriseEvidenceRevision,
} from '@/domain/enterprise/evidence-source'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type {
  WorkloadResultTarget,
  WorkloadResultBinding,
} from '@/domain/enterprise/workload-result-binding'
import { priceRevisionOf, type PriceRevision } from '@/domain/platform/catalog/price-revision'
import { DocumentReleaseCompiler } from '@/infrastructure/publication/release-compiler'
import releaseDocument from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import catalogDocument from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { DbModelCatalogRepository } from '@/infrastructure/db/repositories/db-model-catalog-repository'
import { readBundledModelPerformanceProjection } from '@/infrastructure/reference-data/bundled-model-performance-projection'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import type { EnterpriseDecisionApiDependencies } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createSupplyChainAnalysisRoutes } from '@/infrastructure/http/routes/enterprise-supply-chain-analysis-api'
import { createDecisionAnalysisServices } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { createDecisionFollowupServices } from '@/infrastructure/enterprise/decision-followup-services'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'

export interface TokenSupplyChainDemoCase {
  readonly name: '실시간 고객 지원' | '문서 일괄 검토' | '상품 API 운영'
  readonly serviceId: string
  readonly caseId: string
  readonly caseRevisionId: string
  readonly alternativeRevisionId: string
  readonly scenarioId: string
  readonly jobId: string
  readonly frozen: StoredSupplyChainEvaluation
  readonly selection: DecisionRecord
  readonly execution: DecisionExecutionView
  readonly observationEvidenceRevisionId: string
  readonly followup: DecisionFollowupView
}
/** 한 기존 메모리 SQL fixture에서 실제 저장 명령을 실행하는 시연입니다. 고객 연결이 아닙니다. */
export async function createTokenSupplyChainDemoJourney(
  options: {
    readonly requestAt?: Date
    readonly projectFixture?: Awaited<ReturnType<typeof createProjectHttpFixture>>
    readonly caseNameSuffix?: string
  } = {},
): Promise<{
  readonly fixture: Awaited<ReturnType<typeof createProjectHttpFixture>>
  readonly enterpriseDependencies: EnterpriseDecisionApiDependencies
  readonly observationUnitOfWork: DrizzleEnterpriseObservationUnitOfWork
  readonly followupReader: ReadDecisionFollowup
  readonly publicReference: {
    readonly snapshotId: string
    readonly snapshotHash: string
    readonly originalCatalogHash: string
    readonly priceRevisionIds: readonly string[]
    readonly priceStatus: 'unavailable'
    readonly reasonCode: 'PRICE_EFFECTIVE_DATE_UNKNOWN'
    readonly compilerDetail: string
    readonly publishedReleaseId: null
  }
  readonly cases: readonly TokenSupplyChainDemoCase[]
  readonly close: () => Promise<void>
}> {
  const creationBase =
    options.requestAt === undefined
      ? Date.parse('2026-10-13T01:00:00.000Z')
      : options.requestAt.getTime() - 3 * 3600000
  assert(Number.isFinite(creationBase), '시연 기준 시각이 유효해야 합니다.')
  const at = (index: number, minute = 0) =>
    new Date(creationBase + index * 3600000 + minute * 60000).toISOString()
  const fixture = options.projectFixture ?? (await createFixture())
  const ownsDatabase = options.projectFixture === undefined
  try {
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    let clock = at(0)
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(fixture.database.db, () => clock)
    const capabilities = enterpriseCapabilities({
      services: true,
      decisions: true,
      decision_evaluations: true,
      measurements: true,
      tca: true,
    })
    const deps = {
      ...fixture.deps,
      unitOfWork,
      capabilities,
      requestNow: () => new Date(clock),
      idempotency: { ...fixture.deps.idempotency, unitOfWork },
      supplyChainHydrator: new RegisteredSupplyChainComparisonHydrator({
        hasher: fixture.deps.hasher,
      }),
      createDefaultScenario: {
        execute: async () => ({ ok: true as const, value: syntheticScenario() }),
      },
    }
    const actor = await deps.currentActor.current()
    const context = () => ({ actor, requestId: randomUUID(), now: new Date(clock) })
    const services = createEnterpriseServiceRoutes(deps)
    const decisions = new EnterpriseDecisions(deps)
    const analysis = createDecisionAnalysisServices(deps)
    const routes = createSupplyChainAnalysisRoutes(deps)
    const observationUnitOfWork = new DrizzleEnterpriseObservationUnitOfWork(fixture.database.db, {
      ...deps,
      decisions,
    })
    const observations = new Observations({
      ...deps,
      unitOfWork: observationUnitOfWork,
      measurementParser: new EnterpriseMeasurementParser(),
      revenueParser: new EnterpriseRevenueParser(),
      recordObservationAudit: recordEnterpriseObservationAudit,
    })
    const executionCommands = new ManageDecisionExecution({
      ...deps,
      unitOfWork: observationUnitOfWork,
      decisions,
    })
    const followupServices = createDecisionFollowupServices(observationUnitOfWork, {
      ...deps,
      decisions,
    })
    const followupReader = new ReadDecisionFollowup({
      ...deps,
      unitOfWork: observationUnitOfWork,
      comparisons: followupServices.comparisons,
      attributions: followupServices.attributions,
      // 새 token 계약은 기존 사용 계획을 읽지 않습니다. 해당 구형 분기의 사용을 숨기지 않습니다.
      settings: {
        readInSnapshot: async () => {
          throw new Error('구형 회사 사용 계획은 이 시연에서 등록하지 않았습니다.')
        },
      },
      supplyChainEvaluations: analysis.readSupplyChain,
    })
    const period = {
      start: '2026-10-01T00:00:00.000Z',
      end: '2026-10-02T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    }
    const hasher = deps.hasher
    const fixed = async <T extends EnterpriseRevision>(value: T): Promise<T> => ({
      ...value,
      payloadHash: await enterpriseRevisionHash(value, hasher),
    })
    const publicProjection = await readBundledModelPerformanceProjection('epoch-2026-09-30')
    assert(publicProjection, '보존한 실제 Epoch 번들의 투영이 필요합니다.')
    const catalog = await new DbModelCatalogRepository(fixture.database.db, {
      kind: 'public',
    }).getCatalog('2026-06-workbook')
    const model = catalog.models.find((row) => row.id === 'claude-haiku-4-5')
    assert(
      model &&
        publicProjection.snapshot.models.some(
          (row) => row.subject.kind === 'catalog' && row.subject.catalogModelId === model.id,
        ),
    )
    const originalPrice = catalog.priceRecords.find(
      (row) => row.source === 'model_price_sheet' && row.modelName === model.name,
    )
    assert(originalPrice, '보존한 명시 모델 단가 행이 필요합니다.')
    const rawCatalog = await readFile(
      'src/infrastructure/reference-data/catalogs/2026-06-workbook-models.json',
      'utf8',
    )
    const originalCatalogHash = await hasher.sha256Hex(rawCatalog)
    const sourceEvidence = { sourceId: randomUUID(), runId: randomUUID(), evidenceId: randomUUID() }
    const originalBytes = new TextEncoder().encode(rawCatalog)
    await fixture.database.client.query(
      "insert into catalog_sources(id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours) values($1,'price','public',null,'manual_upload','normalized_document/1',false,24)",
      [sourceEvidence.sourceId],
    )
    await fixture.database.client.query(
      "insert into ingestion_runs(id,source_id,scope_key,trigger,dedup_key,parser_version,status,finished_at,request_id,created_by) values($1,$2,'public','manual_import',$3,'normalized_document/1','completed',$4,'tsc-fixed-workbook-reference',$5)",
      [
        sourceEvidence.runId,
        sourceEvidence.sourceId,
        'tsc-fixed-workbook-reference-' + sourceEvidence.runId,
        clock,
        USER_ID,
      ],
    )
    await fixture.database.client.query(
      "insert into source_evidence(id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version) values($1,$2,$3,'public',$4,0,$5,$6,$7,'application/json',$8,'normalized_document/1')",
      [
        sourceEvidence.evidenceId,
        sourceEvidence.sourceId,
        sourceEvidence.runId,
        'upload:fixed-workbook-model-catalog.json',
        originalCatalogHash,
        originalBytes,
        originalBytes.length,
        clock,
      ],
    )
    const optionId = 'tsc-fixed-haiku-api'
    const prices: PriceRevision[] = []
    for (const [dimension, rate] of [
      ['input_token', originalPrice.inputPerMillion],
      ['output_token', originalPrice.outputPerMillion],
    ] as const) {
      const payload = {
        scope: { kind: 'public' as const },
        logicalKey: `native_api:${model.id}:${dimension}`,
        modelId: model.id,
        optionId,
        provider: model.company,
        channel: 'native_api',
        region: null,
        dimension,
        unitQuantity: '1000000',
        rate: rate.toString(),
        currency: 'USD',
        conditions: {},
        effectiveFrom: null,
        effectiveUntil: null,
        effectiveDateStatus: 'unknown' as const,
        evidenceIds: [sourceEvidence.evidenceId],
        conversionFxRevisionId: null,
      }
      const price = priceRevisionOf({
        ...payload,
        id: randomUUID(),
        contentHash: await hasher.sha256Hex(canonicalJson(payload)),
      })
      prices.push(price)
      await fixture.database.client.query(
        "insert into reference_revisions(id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by,created_at) values($1,'public','public','price',$2,1,$3::jsonb,$4,array[$5]::uuid[],$6,$7)",
        [
          price.id,
          price.logicalKey,
          JSON.stringify(payload),
          price.contentHash,
          sourceEvidence.evidenceId,
          USER_ID,
          clock,
        ],
      )
      await fixture.database.client.query(
        "insert into reference_revision_evidence(revision_id,evidence_id,scope_key) values($1,$2,'public')",
        [price.id, sourceEvidence.evidenceId],
      )
    }
    // 실제 compiler의 적용일 보호를 검증합니다. 자료의 권리·검증 수준과 원 금액을 올리지 않습니다.
    const compiled = await new DocumentReleaseCompiler({
      read: async (id) =>
        id === catalog.releaseId
          ? { releaseDocument, modelCatalogDocument: catalogDocument }
          : null,
    }).compile({
      baseReleaseId: catalog.releaseId,
      releaseId: 'tsc-fixed-workbook-reference',
      scope: { kind: 'public' },
      basePublicReleaseId: null,
      contractPolicy: null,
      prices,
      valuationDate: '2026-10-13',
      definitionChanges: [
        {
          action: 'upsert_api_option',
          logicalKey: 'api-option:' + optionId,
          candidateId: null,
          reason: '보존 workbook 단가의 적용일 미확인 경계를 검증합니다.',
          evidenceIds: [sourceEvidence.evidenceId],
          option: {
            id: optionId,
            name: '보존 Haiku API 참고 가격',
            modelId: model.id,
            provider: model.company,
            channel: 'native_api',
            region: null,
          },
        },
      ],
    })
    assert(!compiled.ok, '미확인 가격 적용일을 계산용 발행으로 승격할 수 없습니다.')
    const publicReference = {
      snapshotId: publicProjection.snapshot.snapshotId,
      snapshotHash: publicProjection.referenceProjection.contentHash,
      originalCatalogHash,
      priceRevisionIds: prices.map((price) => price.id),
      priceStatus: 'unavailable' as const,
      reasonCode: 'PRICE_EFFECTIVE_DATE_UNKNOWN' as const,
      compilerDetail: compiled.detail,
      publishedReleaseId: null,
    }
    const cases: TokenSupplyChainDemoCase[] = []
    const profiles = [
      {
        name: '실시간 고객 지원' as const,
        mode: 'realtime' as const,
        modelKey: 'synthetic-support-model',
        unit: 'request' as const,
        fee: '500',
      },
      {
        name: '문서 일괄 검토' as const,
        mode: 'batch' as const,
        modelKey: 'synthetic-document-model',
        unit: 'item' as const,
        fee: '0',
      },
      {
        name: '상품 API 운영' as const,
        mode: 'realtime' as const,
        modelKey: model.id,
        unit: 'request' as const,
        fee: null,
      },
    ]
    for (const [index, profile] of profiles.entries()) {
      clock = at(index)
      const serviceResponse = await callRoute(
        services.servicesCreate,
        fixture.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
          dataMode: 'demo',
          name: profile.name,
          purpose: '합성 자료로 공급 방식의 저장과 후속 조회를 검증합니다.',
          ownerRole: '운영 책임자',
          consumerScope: '합성 시연',
          effectivePeriod: period,
        }),
        { organizationId: ORG_ID },
      )
      assert.equal(serviceResponse.status, 201, JSON.stringify(serviceResponse.body))
      const service = serviceResponse.body as { service: { id: string }; revision: { id: string } }
      const outcomes = new ServiceOutcomes(deps)
      const definition = await outcomes.save(context(), {
        scope,
        serviceId: service.service.id,
        parentRevisionId: null,
        kind: 'outcome_definition',
        fields: {
          status: 'complete',
          outcomeKind: 'joint_quality_slo',
          outcomeUnit: profile.unit === 'item' ? 'reviewed_item' : 'resolved_request',
          unit: profile.unit,
          period,
          populationId: `tsc-demo-${index + 1}`,
          deduplicationRule: 'outcome_id',
          completionRule: '합성 등록 업무의 최종 완료를 셉니다.',
          qualityRule: '동일 업무에서 품질 합격을 확인합니다.',
          sloRule: '동일 업무의 종단 지연 합격을 확인합니다.',
          maxAttempts: 2,
          reworkDeadline: period.end,
          humanReviewPolicy: '검수 공수는 원가와 분리 없이 포함할 대상입니다.',
          failurePolicy: '실패·취소를 성공으로 바꾸지 않습니다.',
        },
      })
      assert('outcomeKind' in definition)
      const requirement = await outcomes.save(context(), {
        scope,
        serviceId: service.service.id,
        parentRevisionId: null,
        kind: 'requirement',
        contractVersion: 'token-supply-chain/1',
        fields: {
          definitionRevisionId: definition.id,
          status: 'complete',
          period,
          populationId: definition.populationId,
          unit: profile.unit,
          minimumQualityScore: '0.9',
          maximumE2eMs: '1000',
          maximumAttempts: 2,
          supplyChain: {
            format: 'workload-supply-chain-requirement',
            version: 1,
            languages: ['ko'],
            capabilities: ['text'],
            minimumContextTokens: 1000,
            minimumQualityPassRate: '0.9',
            minimumSloPassRate: '0.9',
            policy: {
              processingRegions: ['KR'],
              storageRegions: ['KR'],
              maximumRetentionDays: 0,
              allowsTraining: false,
              requiresTenantIsolation: true,
              allowedLicenses: ['synthetic-contract'],
            },
          },
        },
      })
      assert('maximumE2eMs' in requirement)
      const target = {
        type: 'service' as const,
        serviceId: service.service.id,
        serviceRevisionId: service.revision.id,
      }
      const candidate = (key: string): DecisionCandidateInputDto => ({
        key,
        name: key === 'baseline' ? '현행 구성' : profile.name + ' 등록 공급안',
        changeType: key === 'baseline' ? 'status_quo' : index === 2 ? 'api' : 'self_hosted',
        period,
        costCoverage: 'unknown',
        missingCostFields: ['full_tca'],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'REGISTERED_RESULT_REQUIRED' },
        components: [{ target, execution: null, period, humanMinutes: null, costLines: [] }],
        assumptions: [
          {
            field: 'synthetic',
            statement: '합성 시연 자료입니다. 고객 실측·확보·계약 집행을 확인하지 않았습니다.',
          },
        ],
        evidence: [],
      })
      let fields: DecisionCaseFieldsDto = {
        name: profile.name + (options.caseNameSuffix ?? ' 공급 검토'),
        purpose: '품질·종단 SLO·정책을 확인하고 공급안을 기록합니다.',
        decisionType: 'operating_model',
        ownerRole: '운영 책임자',
        targets: [target],
        period,
        currency: 'KRW',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: definition.id,
        requirementRevisionId: requirement.id,
        costBoundaryRevisionId: null,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
        baselineKey: 'baseline',
        candidates: [candidate('baseline'), candidate('change')],
      }
      let view = await decisions.create(context(), {
        scope,
        fields,
        logicalCommandId: randomUUID(),
      })
      const selected = view.alternatives.find(
        (row) => row.id !== view.revision.baselineAlternativeRevisionId,
      )
      assert(selected)
      const configurationValues = {
        modelKey: profile.modelKey,
        engineKey: 'synthetic-engine-v1',
        precisionKey: 'bf16',
        inputTokens: 1000,
        outputTokens: 100,
        concurrency: 1,
      }
      const configuration = {
        ...configurationValues,
        configurationHash: await hasher.sha256Hex(canonicalJson(configurationValues)),
      }
      const workloadTarget: WorkloadResultTarget = {
        configurationKey: `tsc-demo-config-${index + 1}`,
        configurationHash: configuration.configurationHash,
        packRevisionId: randomUUID(),
        packHash: await hasher.sha256Hex(`synthetic-workload-pack-${index + 1}`),
        cohortId: `tsc-demo-cohort-${index + 1}`,
        split: 'test',
        holdout: true,
      }
      const declaration = (
        caseRevisionId: string,
        alternativeRevisionId: string,
      ): RegisteredSupplyChainScenario => ({
        format: 'registered-supply-chain-scenario',
        version: 1,
        caseRevisionId,
        alternativeRevisionId,
        requirementRevisionId: requirement.id,
        applicabilityRevisionId: randomUUID(),
        mode: profile.mode,
        supplyKind: index === 2 ? 'model_endpoint' : 'gpu_recipe',
        demand: '50',
        hours: '24',
        configuration,
        probe: { observedPeriod: period, replicas: 1 },
        topology:
          index === 2
            ? null
            : {
                physicalChipsPerReplica: 8,
                physicalChipIds: [],
                rentalChipBundle: 8,
                minimumCommittedChips: 0,
                minimumRentalHours: '24',
                allocatedPhysicalChips: 16,
                recipeFits: true,
              },
        deadline: { statistic: 'maximum', valueMs: '1000', coverage: 'complete_lifecycle' },
        failureDomainKeys: ['synthetic-zone-kr'],
        reserveFailureDomainKeys: [],
        endpointPolicy: {
          processingRegions: ['KR'],
          storageRegions: ['KR'],
          maximumRetentionDays: 0,
          allowsTraining: false,
          tenantIsolation: true,
          license: 'synthetic-contract',
        },
        costs:
          profile.fee === null
            ? null
            : {
                asOf: '2026-10-13',
                fxRefs: [],
                gpu: null,
                electricity: null,
                labor: [],
                capital: null,
                fixedFees: [
                  {
                    id: 'fixed-adjustment',
                    amount: profile.fee,
                    currency: 'KRW',
                    inclusion: 'additional',
                  },
                ],
              },
        cashComparison: null,
      })
      // 등록 결과 원천을 먼저 보존합니다. 이 예비 capture는 분석 scenario로 선택하지 않습니다.
      const resultSource = await unitOfWork.writeSnapshot((tx) =>
        registerSupplyChainScenarioFixture({
          repository: tx.evidence,
          hasher,
          scope,
          nextId: randomUUID,
          scenarioId: randomUUID(),
          declaration: declaration(view.revision.id, selected.id),
          serviceId: service.service.id,
          serviceRevisionId: service.revision.id,
          actorId: USER_ID,
          at: clock,
          observedProbe: false,
        }),
      )
      const row = {
        kind: 'quality',
        evaluationStage: 'joint_quality_slo',
        sourceRecordKey: 'joint-full-population',
        serviceId: service.service.id,
        definitionRevisionId: definition.id,
        populationId: definition.populationId,
        period,
        occurredAt: period.start,
        populationCount: '100',
        eligibleCount: '100',
        missingCount: '0',
        qualityPassedCount: '98',
        sloPassedCount: '97',
        jointPassedCount: '95',
        jointBasis: 'direct_joint',
        sampleMethod: 'full_population',
      }
      const sourceText = JSON.stringify([row]),
        sourceHash = await hasher.sha256Hex(sourceText)
      const mappingRevisionId = randomUUID()
      const preview = await observations.previewMeasurement(context(), {
        scope,
        sourceText,
        sourceLocation: 'synthetic:registered-tsc-joint-result',
        fields: {
          serviceId: service.service.id,
          definitionRevisionId: definition.id,
          measurementKind: 'quality',
          sourceRevisionId: resultSource.source.id,
          mappingRevisionId,
          parserVersion: 'enterprise-measurement-json/1',
          period,
          populationId: definition.populationId,
          unit: profile.unit,
          cohort: {
            cohortId: workloadTarget.cohortId,
            basis: 'cohort_complete',
            closed: true,
            observedUntil: period.end,
            expectedPopulationCount: '100',
          },
          datumBasis: 'assumed',
          provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
          completeness: { kind: 'complete' },
          workloadResultMetadata: {
            ...workloadTarget,
            format: 'registered-workload-result-metadata',
            version: 1,
            sourceHash,
            sampleMethod: 'full_population',
            sampleCount: '100',
            missingCount: '0',
            languages: ['ko'],
            capabilities: ['text'],
            contextTokens: 1000,
            maximumE2eMs: '1000',
            qualityScoreThreshold: '0.9',
            basis: 'synthetic',
          },
        },
      })
      const checked = await observations.validateMeasurement(context(), {
        scope,
        importId: preview.import.id,
        expectedGeneration: preview.import.generation,
        mappingRevisionId,
      })
      const dataset = await observations.confirmMeasurement(context(), {
        scope,
        importId: preview.import.id,
        expectedImportGeneration: checked.generation,
        validationHash: checked.validationHash,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      const packet = await resolveRegisteredWorkloadResult(hasher, {
        scope,
        definition,
        requirement,
        target: workloadTarget,
        at: clock,
        resolved: {
          kind: 'dataset',
          dataset: dataset.revision,
          sourceImport: preview.import,
          currentRights: resultSource.rights,
          currentSourceState: resultSource.state.state,
          sourceStateRevisionId: resultSource.state.id,
        },
      })
      const binding: WorkloadResultBinding =
        packet.binding ??
        (() => {
          throw new Error('등록 결과 binding이 필요합니다.')
        })()
      const candidates: DecisionCandidateInputDto[] = view.alternatives.map((alternative) => ({
        key: alternative.entityId,
        alternativeId: alternative.entityId,
        name: alternative.name,
        changeType: alternative.changeType,
        period,
        costCoverage: 'unknown',
        missingCostFields: ['full_tca'],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'FULL_LIFECYCLE_OUTCOME_UNCONFIRMED' },
        components: [{ target, execution: null, period, humanMinutes: null, costLines: [] }],
        assumptions: alternative.assumptions,
        evidence: alternative.evidence,
        workloadResultBindings: alternative.id === selected.id ? [binding] : [],
        ...(alternative.publicEvidenceTransfer
          ? { publicEvidenceTransfer: alternative.publicEvidenceTransfer }
          : {}),
        serverResolvedOrigin: {
          syntheticDependency: true,
          outcomeConfidence: null,
          economicEventIds: [[]],
          costLineProvenances: [[]],
          appliedEffectRefs: [[]],
        },
      }))
      fields = {
        ...fields,
        baselineKey: view.alternatives.find(
          (alternative) => alternative.id === view.revision.baselineAlternativeRevisionId,
        )!.entityId,
        candidates,
      }
      view = await decisions.revise(context(), {
        scope,
        caseId: view.decisionCase.id,
        expectedRevisionId: view.revision.id,
        expectedGeneration: view.decisionCase.generation,
        fields,
        logicalCommandId: randomUUID(),
      })
      const alternative = view.alternatives.find((value) => value.entityId === selected.entityId)
      assert(alternative)
      const scenarioId = randomUUID()
      const registered = await unitOfWork.writeSnapshot((tx) =>
        registerSupplyChainScenarioFixture({
          repository: tx.evidence,
          hasher,
          scope,
          nextId: randomUUID,
          scenarioId,
          declaration: declaration(view.revision.id, alternative.id),
          serviceId: service.service.id,
          serviceRevisionId: service.revision.id,
          actorId: USER_ID,
          at: clock,
          observedProbe: true,
          probePopulationId: dataset.revision.populationId,
          probeUnit: profile.unit,
        }),
      )
      const caseId = view.decisionCase.id,
        params = { organizationId: ORG_ID, caseId },
        path = `/api/organizations/${ORG_ID}/enterprise/decision-cases/${caseId}`
      const commandId = randomUUID()
      const queued = await callRoute(
        routes.supplyChainAnalyses,
        fixture.request(
          path + '/supply-chain-analyses',
          'POST',
          {
            dataMode: 'demo',
            contractVersion: 'token-supply-chain/1',
            expectedCaseRevisionId: view.revision.id,
            expectedCostBasis: 'period_cost',
            scenarioIds: [scenarioId],
          },
          commandId,
        ),
        params,
      )
      assert.equal(queued.status, 202, JSON.stringify(queued.body))
      const job = queued.body as { jobId: string }
      const completed = await analysis.jobs.run(context(), scope, job.jobId, randomUUID())
      assert.equal(completed.state, 'completed', completed.errorCode ?? 'job 완료가 필요합니다.')
      const result = completed.result
      assert(result?.version === 2 && result.analysisKind === 'supply_chain_comparison')
      const saved = await callRoute(
        routes.supplyChainFreeze,
        fixture.request(path + '/evaluations/workflow/supply-chain', 'POST', {
          dataMode: 'demo',
          contractVersion: 'token-supply-chain/1',
          expectedCaseRevisionId: view.revision.id,
          completedJobId: job.jobId,
          expectedInputHash: completed.inputHash,
          expectedResultHash: result.resultHash,
          expectedProjectionHash: result.output.document.projectionHash,
          expectedSourceManifestHash: result.output.document.sourceManifestHash,
        }),
        params,
      )
      assert.equal(saved.status, 201, JSON.stringify(saved.body))
      const frozen = saved.body as StoredSupplyChainEvaluation
      const eligible = frozen.document.result.rows.find(
        (value) => value.alternativeRevisionId === alternative.id,
      )
      assert(eligible?.executionEligible, JSON.stringify(eligible))
      const selection = await decisions.record(context(), {
        scope,
        caseId,
        expectedCaseRevisionId: view.revision.id,
        logicalCommandId: randomUUID(),
        evaluationRunId: frozen.id,
        evaluationContractVersion: 'token-supply-chain/1',
        expectedCurrentDecisionRecordId: null,
        selectionType: 'select',
        selectedAlternativeRevisionId: alternative.id,
        reason: '합성 등록 조건의 공급안을 선택합니다. 승인·확보·실현 절감이 아닙니다.',
        conditions: [],
      })
      let execution = await executionCommands.create(context(), {
        scope,
        caseId,
        decisionRecordId: selection.id,
        evaluationFingerprint: frozen.document.fingerprint,
        fields: {
          ownerRole: 'admin',
          assigneeUserId: USER_ID,
          plannedStart: at(index, 10),
          plannedEnd:
            options.requestAt === undefined ? '2026-10-14T00:00:00.000Z' : at(index, 24 * 60),
          targetDescription: '합성 공급 구성 적용',
          successCriteria: ['고정 선택과 적용 원천을 대사합니다.'],
          rollbackCriteria: ['품질·SLO·정책 위반이면 원래 구성으로 복귀합니다.'],
        },
      })
      execution = await executionCommands.transition(context(), {
        scope,
        caseId,
        planId: execution.planId,
        expectedRevisionId: execution.revisionId,
        expectedGeneration: execution.generation,
        state: 'in_progress',
      })
      clock = at(index, 11)
      execution = await executionCommands.recordObservation(context(), {
        scope,
        caseId,
        planId: execution.planId,
        expectedRevisionId: execution.revisionId,
        expectedGeneration: execution.generation,
        observation: {
          occurredAt: at(index, 10),
          outcome: 'applied',
          description: '합성 적용 사건을 실제 격리 저장소에 등록했습니다.',
          correctsObservationRevisionId: null,
        },
      })
      execution = await executionCommands.transition(context(), {
        scope,
        caseId,
        planId: execution.planId,
        expectedRevisionId: execution.revisionId,
        expectedGeneration: execution.generation,
        state: 'applied',
      })
      const applied = execution.observations.at(-1)
      assert(applied)
      // 이전 probe 기간을 적용 이후 실측으로 바꾸지 않습니다. 효과의 비교 가능성은 서버가 unknown으로 판정합니다.
      const observation: RegisteredSupplyChainObservation = {
        format: 'registered-supply-chain-observation',
        version: 1,
        context: {
          ...scope,
          serviceId: service.service.id,
          serviceKey: service.service.id,
          period,
          populationId: definition.populationId,
          cohortId: workloadTarget.cohortId,
          configurationKey: workloadTarget.configurationKey,
          configurationHash: configuration.configurationHash,
          definitionKey: definition.id,
          definitionRevisionId: definition.id,
          definitionHash: definition.payloadHash,
          requirementRevisionId: requirement.id,
          requirementHash: requirement.payloadHash,
          unit: profile.unit,
        },
        decisionRecordId: selection.id,
        executionObservationRevisionId: applied.id,
        executionObservationHash: applied.payloadHash,
        applicationCoverageRevisionId: null,
        billing: { closed: null, allPaidAttemptsConfirmed: null, observedAt: null },
        factRefs: [],
        registeredResult: binding,
        costPolicy: { adjustmentPolicy: 'unknown', eventRelations: [] },
      }
      clock = at(index, 20)
      const observationEvidenceRevisionId = randomUUID()
      await unitOfWork.writeSnapshot(async (tx) => {
        const evidenceContext = { ...scope, scope: 'organization' as const }
        const text = canonicalJson(observation),
          bytes = new TextEncoder().encode(text),
          rawBytesHash = await hasher.sha256Hex(text)
        const sourceLocation = 'document:synthetic-observation-' + observationEvidenceRevisionId
        const source = await fixed({
          ...registered.source,
          id: randomUUID(),
          entityId: randomUUID(),
          createdAt: clock,
          sourceLocation,
          sourceSchemaVersion: 'registered-supply-chain-observation/1',
        })
        await tx.evidence.insertSource({
          context: evidenceContext,
          id: source.entityId,
          currentRevisionId: null,
          generation: 0,
          createdAt: clock,
          updatedAt: clock,
          createdBy: USER_ID,
        })
        assert(
          await tx.evidence.saveSourceRevision(evidenceContext, {
            revision: source,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }),
        )
        const rights = await fixed({
          ...registered.rights,
          id: randomUUID(),
          entityId: randomUUID(),
          createdAt: clock,
          checkedAt: clock,
          sourceRevisionId: source.id,
          evidenceLocation: 'document:synthetic-observation-fixture-rights',
        })
        assert(
          await tx.evidence.saveRightsRevision(evidenceContext, {
            revision: rights,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }),
        )
        const state = await fixed({
          ...registered.state,
          id: randomUUID(),
          entityId: randomUUID(),
          createdAt: clock,
          sourceRevisionId: source.id,
          reasonCode: 'SYNTHETIC_OBSERVATION_FIXTURE',
        })
        assert(
          await tx.evidence.saveSourceState(evidenceContext, {
            revision: state,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }),
        )
        const capture = await fixed<EnterpriseEvidenceCaptureRevision>({
          ...registered.capture,
          id: randomUUID(),
          entityId: randomUUID(),
          createdAt: clock,
          createdBy: USER_ID,
          sourceRevisionId: source.id,
          rightsRevisionId: rights.id,
          capture: {
            mode: 'stored',
            sourceLocation,
            storageLocation: 'native:' + rawBytesHash,
            bodyStored: true,
            rawBytesHash,
            capturedAt: clock,
            mimeType: 'application/json',
            encoding: 'utf-8',
            byteLength: bytes.length,
          },
          storage: { kind: 'native' },
        })
        await tx.evidence.insertCapture(capture, bytes)
        const evidence = await fixed<EnterpriseEvidenceRevision>({
          ...registered.evidence,
          id: observationEvidenceRevisionId,
          entityId: randomUUID(),
          context: evidenceContext,
          sourceRevisionId: source.id,
          rightsRevisionId: rights.id,
          createdAt: clock,
          createdBy: USER_ID,
          captureRevisionId: capture.id,
          method: 'registered-supply-chain-observation/1',
          obtainedBy: 'reported',
          measurementBoundary: 'synthetic_application_and_fixed_probe',
        })
        await tx.evidence.insertEvidence(evidence)
      })
      clock = at(index, 30)
      const followup = await followupReader.execute(context(), {
        scope,
        caseId,
        decisionRecordId: selection.id,
        contractVersion: 'token-supply-chain/1',
        supplyChainEvaluationId: frozen.id,
        supplyChainFingerprint: frozen.document.fingerprint,
        alternativeRevisionId: alternative.id,
        observationEvidenceRevisionId,
      })
      cases.push({
        name: profile.name,
        serviceId: service.service.id,
        caseId,
        caseRevisionId: view.revision.id,
        alternativeRevisionId: alternative.id,
        scenarioId,
        jobId: job.jobId,
        frozen,
        selection,
        execution,
        observationEvidenceRevisionId,
        followup,
      })
    }
    return {
      fixture,
      enterpriseDependencies: deps,
      observationUnitOfWork,
      followupReader,
      publicReference,
      cases,
      close: () => (ownsDatabase ? fixture.database.close() : Promise.resolve()),
    }
  } catch (error) {
    if (ownsDatabase) await fixture.database.close()
    throw error
  }
}
