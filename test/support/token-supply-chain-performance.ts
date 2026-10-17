import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createProjectHttpFixture } from './project-http'
import { ORG_ID, USER_ID } from './platform-db'
import { callRoute } from './http'
import { createPerformanceQueryCounter } from './performance-query-counter'
import { registerSupplyChainScenarioFixture } from './registered-supply-chain-scenario-fixture'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { createSupplyChainAnalysisRoutes } from '@/infrastructure/http/routes/enterprise-supply-chain-analysis-api'
import { createDecisionAnalysisServices } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { createDecisionHomeRoute } from '@/infrastructure/http/routes/enterprise-decision-home-api'
import { createEvidenceTransferRoutes } from '@/infrastructure/http/routes/enterprise-evidence-transfers-api'
import { createBundledBenchmarkRepository } from '@/infrastructure/reference-data/bundled-benchmarks'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { ServiceOutcomes } from '@/application/enterprise/use-cases/service-outcomes'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { EnterpriseEvidenceTransfers } from '@/application/enterprise/use-cases/evidence-transfers'
import { RegisteredSupplyChainComparisonHydrator } from '@/application/enterprise/registered-supply-chain-hydrator'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  DecisionCaseFieldsDto,
  DecisionCandidateInputDto,
} from '@/application/enterprise/dtos/decisions'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { RegisteredSupplyChainScenario } from '@/application/enterprise/registered-supply-chain-scenarios'
import type { SupplyChainEvidenceSelection } from '@/domain/enterprise/public-evidence-selection'

export const SUPPLY_CHAIN_PERFORMANCE_WORKLOADS = 50
export const SUPPLY_CHAIN_PERFORMANCE_AT = '2026-10-13T09:00:00.000Z'
export interface SupplyChainPerformanceSeedProgress {
  readonly stage: string
  readonly workloadIndex: number | null
  readonly completedWorkloads: number
}

/** 기존 fixture의 업무 DB 하나를 사용합니다. migration template에는 업무·계측 요청을 저장하지 않습니다. */
export async function createTokenSupplyChainPerformanceFixture(
  onSeedProgress?: (value: SupplyChainPerformanceSeedProgress) => void,
) {
  let completedWorkloads = 0
  const progress = (stage: string, workloadIndex: number | null = null) =>
    onSeedProgress?.({ stage, workloadIndex, completedWorkloads })
  progress('database_setup')
  const queryCounter = createPerformanceQueryCounter()
  const fixture = await createProjectHttpFixture((sql) => queryCounter.record(sql))
  try {
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const hasher = new NodeSha256Hasher()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(
      fixture.database.db,
      () => SUPPLY_CHAIN_PERFORMANCE_AT,
    )
    const deps = {
      ...fixture.deps,
      unitOfWork,
      hasher,
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        measurements: true,
        tca: true,
      }),
      requestNow: () => new Date(SUPPLY_CHAIN_PERFORMANCE_AT),
      idempotency: { ...fixture.deps.idempotency, unitOfWork, hasher },
      supplyChainHydrator: new RegisteredSupplyChainComparisonHydrator({ hasher }),
    }
    const decisions = new EnterpriseDecisions(deps)
    const analyses = createDecisionAnalysisServices(deps)
    const analysisRoutes = createSupplyChainAnalysisRoutes(deps)
    const services = createEnterpriseServiceRoutes(deps)
    const outcomes = new ServiceOutcomes(deps)
    const observationUnitOfWork = new DrizzleEnterpriseObservationUnitOfWork(fixture.database.db, {
      ...deps,
      decisions,
    })
    const observationDeps = {
      ...deps,
      unitOfWork: observationUnitOfWork,
      measurementParser: new EnterpriseMeasurementParser(),
      revenueParser: new EnterpriseRevenueParser(),
      recordObservationAudit: recordEnterpriseObservationAudit,
    }
    const observations = new Observations(observationDeps)
    const actor = await fixture.deps.currentActor.current()
    const context = () => ({
      actor,
      now: new Date(SUPPLY_CHAIN_PERFORMANCE_AT),
      requestId: randomUUID(),
    })
    const period = {
      start: '2026-10-01T00:00:00.000Z',
      end: '2026-10-02T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    }
    const cases: {
      serviceId: string
      caseId: string
      caseRevisionId: string
      requirementRevisionId: string
      scenarioId: string
      frozen: StoredSupplyChainEvaluation
    }[] = []
    for (let index = 0; index < SUPPLY_CHAIN_PERFORMANCE_WORKLOADS; index++) {
      const name = `합성 성능 업무 ${index + 1}`
      progress('service_create', index)
      const registered = await callRoute(
        services.servicesCreate,
        fixture.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
          dataMode: 'demo',
          name,
          purpose: '격리 성능 fixture의 실제 업무 등록',
          ownerRole: '운영 책임자',
          consumerScope: '합성 성능 계측',
          effectivePeriod: period,
        }),
        { organizationId: ORG_ID },
      )
      assert.equal(registered.status, 201, JSON.stringify(registered.body))
      const service = registered.body as { service: { id: string }; revision: { id: string } }
      progress('outcome_definition_save', index)
      const definition = await outcomes.save(context(), {
        scope,
        serviceId: service.service.id,
        parentRevisionId: null,
        kind: 'outcome_definition',
        fields: {
          status: 'complete',
          outcomeKind: 'joint_quality_slo',
          outcomeUnit: 'resolved_request',
          unit: 'request',
          period,
          populationId: `performance-population-${index}`,
          deduplicationRule: 'outcome_id',
          completionRule: '최종 완료만 계산합니다.',
          qualityRule: '같은 업무의 품질 확인이 필요합니다.',
          sloRule: '같은 업무의 종단 지연 확인이 필요합니다.',
          maxAttempts: 2,
          reworkDeadline: period.end,
          humanReviewPolicy: '검수 공수는 미확인입니다.',
          failurePolicy: '실패를 성공으로 바꾸지 않습니다.',
        },
      })
      assert('outcomeKind' in definition)
      progress('requirement_save', index)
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
          unit: 'request',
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
        name: `${name} ${key}`,
        changeType: key === 'baseline' ? 'status_quo' : 'self_hosted',
        period,
        costCoverage: 'unknown',
        missingCostFields: ['full_tca'],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'REGISTERED_RESULT_REQUIRED' },
        components: [{ target, execution: null, period, humanMinutes: null, costLines: [] }],
        assumptions: [
          {
            field: 'synthetic',
            statement: '합성 성능 fixture이며 고객 실측·확보·계약 집행이 아닙니다.',
          },
        ],
        evidence: [],
      })
      const fields: DecisionCaseFieldsDto = {
        name,
        purpose: '고정 등록 입력과 현재 권리의 HTTP 성능을 측정합니다.',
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
      progress('case_create', index)
      const view = await decisions.create(context(), {
        scope,
        fields,
        logicalCommandId: randomUUID(),
      })
      const alternative = view.alternatives.find(
        (row) => row.id !== view.revision.baselineAlternativeRevisionId,
      )
      assert(alternative)
      const configurationValues = {
        modelKey: 'synthetic-performance-model',
        engineKey: 'synthetic-engine-v1',
        precisionKey: 'bf16',
        inputTokens: 1000,
        outputTokens: 100,
        concurrency: 1,
      }
      const scenarioId = randomUUID()
      const declaration: RegisteredSupplyChainScenario = {
        format: 'registered-supply-chain-scenario',
        version: 1,
        caseRevisionId: view.revision.id,
        alternativeRevisionId: alternative.id,
        requirementRevisionId: requirement.id,
        applicabilityRevisionId: randomUUID(),
        mode: 'realtime',
        supplyKind: 'gpu_recipe',
        demand: '50',
        hours: '24',
        configuration: {
          ...configurationValues,
          configurationHash: await hasher.sha256Hex(canonicalJson(configurationValues)),
        },
        probe: { observedPeriod: period, replicas: 1 },
        topology: {
          physicalChipsPerReplica: 8,
          physicalChipIds: [],
          rentalChipBundle: 8,
          minimumCommittedChips: 0,
          minimumRentalHours: '24',
          allocatedPhysicalChips: null,
          recipeFits: null,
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
        costs: null,
        cashComparison: null,
      }
      progress('scenario_capture_register', index)
      await unitOfWork.writeSnapshot((tx) =>
        registerSupplyChainScenarioFixture({
          repository: tx.evidence,
          hasher,
          scope,
          nextId: randomUUID,
          scenarioId,
          declaration,
          serviceId: service.service.id,
          serviceRevisionId: service.revision.id,
          actorId: USER_ID,
          at: SUPPLY_CHAIN_PERFORMANCE_AT,
          observedProbe: false,
        }),
      )
      const caseId = view.decisionCase.id
      const path = `/api/organizations/${ORG_ID}/enterprise/decision-cases/${caseId}`
      const params = { organizationId: ORG_ID, caseId }
      progress('N06_enqueue', index)
      const queued = await callRoute(
        analysisRoutes.supplyChainAnalyses,
        fixture.request(path + '/supply-chain-analyses', 'POST', {
          dataMode: 'demo',
          contractVersion: 'token-supply-chain/1',
          expectedCaseRevisionId: view.revision.id,
          expectedCostBasis: 'period_cost',
          scenarioIds: [scenarioId],
        }),
        params,
      )
      assert.equal(queued.status, 202, JSON.stringify(queued.body))
      const job = queued.body as DecisionAnalysisJobView
      progress('N06_job_complete', index)
      const completed = await analyses.jobs.run(context(), scope, job.jobId, randomUUID())
      assert.equal(completed.state, 'completed', completed.errorCode ?? '분석 완료가 필요합니다.')
      const result = completed.result
      assert(result?.version === 2 && result.analysisKind === 'supply_chain_comparison')
      progress('N07_freeze', index)
      const saved = await callRoute(
        analysisRoutes.supplyChainFreeze,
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
      assert.deepEqual(frozen.document.inputManifest.input.scenarioIds, [scenarioId])
      assert.equal(frozen.document.reviewOnly, true)
      assert(
        frozen.document.result.rows.every((row) => row.counts === null && !row.executionEligible),
        '미등록 QA를 합격·0으로 채울 수 없습니다.',
      )
      progress('review_condition_save', index)
      const condition = await observations.revise(context(), {
        scope,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'review_condition',
          serviceId: service.service.id,
          targetRevisionId: frozen.id,
          condition: { kind: 'deadline', dueAt: period.end },
        },
      })
      progress('review_signal_save', index)
      await observations.revise(context(), {
        scope,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'review_signal',
          serviceId: service.service.id,
          conditionRevisionId: condition.revision.id,
          targetRevisionId: frozen.id,
          causeKey: `performance-review-${index}`,
          state: 'open',
          newEvaluationRunId: null,
          syntheticDependency: true,
        },
      })
      cases.push({
        serviceId: service.service.id,
        caseId,
        caseRevisionId: view.revision.id,
        requirementRevisionId: requirement.id,
        scenarioId,
        frozen,
      })
      completedWorkloads = cases.length
    }
    progress('verify_persisted_workloads')
    assert.equal(
      new Set(cases.map((row) => row.serviceId)).size,
      SUPPLY_CHAIN_PERFORMANCE_WORKLOADS,
    )
    const stored = await fixture.database.client.query<{
      services: number
      cases: number
      definitions: number
      requirements: number
      frozen: number
    }>(
      `select (select count(*)::int from business_services where organization_id=$1 and data_mode='demo') services,
      (select count(*)::int from enterprise_decision_cases where organization_id=$1 and data_mode='demo') cases,
      (select count(*)::int from outcome_definition_revisions where organization_id=$1 and data_mode='demo') definitions,
      (select count(*)::int from workload_requirement_revisions where organization_id=$1 and data_mode='demo') requirements,
      (select count(*)::int from enterprise_decision_evaluations where organization_id=$1 and data_mode='demo' and format='ai-cost-dashboard/token-supply-chain-evaluation') frozen`,
      [ORG_ID],
    )
    assert.deepEqual(stored.rows[0], {
      services: 50,
      cases: 50,
      definitions: 50,
      requirements: 50,
      frozen: 50,
    })
    progress('public_preview_references')
    const snapshot = await createBundledBenchmarkRepository().getSnapshot()
    const curve = snapshot.curves[0]
    assert(curve)
    const scenario = snapshot.scenarios.find(
      (row) =>
        row.benchmarkType === curve.key.benchmarkType &&
        row.isl === curve.key.isl &&
        row.osl === curve.key.osl,
    )
    assert(scenario)
    const selection: SupplyChainEvidenceSelection = {
      kind: 'gpu_recipe',
      benchmark: {
        snapshotId: snapshot.snapshotId,
        contentHash: snapshot.contentHash,
        modelKey: curve.key.model,
        scenarioId: scenario.id,
        precision: curve.key.precision,
        hardwareId: curve.key.hardwareId,
        curveId: curve.id,
      },
      price: null,
    }
    const transfers = new EnterpriseEvidenceTransfers({ unitOfWork, hasher, decisions })
    const preview = createEvidenceTransferRoutes({ ...deps, transfers }).preview
    const home = createDecisionHomeRoute(observationDeps)
    progress('ready')
    return {
      fixture,
      deps,
      scope,
      cases,
      selection,
      queryCounter,
      unitOfWork,
      analyses,
      home,
      preview,
      enqueue: analysisRoutes.supplyChainAnalyses,
      persistedCounts: stored.rows[0]!,
      close: () => fixture.database.close(),
    }
  } catch (error) {
    await fixture.database.close()
    throw error
  }
}
