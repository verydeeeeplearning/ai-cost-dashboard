import { describe, expect, it } from 'vitest'
import {
  projectRegisteredScenarioCapacity,
  isRegisteredCompanyApiScenario,
  type RegisteredScenarioCapacityInput,
  type RegisteredSupplyChainScenario,
} from '@/application/enterprise/registered-supply-chain-scenarios'
import type { SupplyChainCapacityBasis } from '@/domain/enterprise/supply-chain-capacity'
import type { RegisteredWorkloadResultPacket } from '@/domain/enterprise/workload-result-binding'
import type { EnterpriseEvidenceRevision } from '@/domain/enterprise/evidence-source'
import type { MeasurementDatasetRevision } from '@/domain/enterprise/measurement-dataset'
import { measurementDataset, outcomeRow } from '../../../support/enterprise-measurements'
import { uid, metadata } from '../../domain/enterprise/decision-fixtures'
import { parseRegisteredSupplyChainScenario } from '@/application/enterprise/registered-supply-chain-scenario-capture'

const period = { start: '2026-11-01T00:00:00Z', end: '2026-11-02T00:00:00Z', timeZone: 'UTC' }
const dataset = measurementDataset([outcomeRow()])
const basis: SupplyChainCapacityBasis = {
  organizationId: dataset.organizationId,
  dataMode: dataset.dataMode,
  serviceKey: 'support',
  period,
  populationId: dataset.populationId,
  cohortId: dataset.cohort.cohortId,
  configurationKey: 'recipe-a',
  definitionKey: 'joint',
  unit: 'item',
  definitionRevisionId: dataset.definitionRevisionId,
  definitionHash: 'a'.repeat(64),
  requirementRevisionId: uid(21),
  requirementHash: 'b'.repeat(64),
  resultBinding: {
    result: { kind: 'dataset', revisionId: dataset.id, payloadHash: dataset.payloadHash },
    metadataHash: 'c'.repeat(64),
    targetHash: 'd'.repeat(64),
    applicability: 'direct',
  },
  modelKey: 'model-a',
  engineKey: 'engine-a',
  precisionKey: 'bf16',
  inputTokens: 1000,
  outputTokens: 100,
  concurrency: 1,
}
const target = {
  configurationKey: basis.configurationKey,
  configurationHash: 'e'.repeat(64),
  packRevisionId: 'rubric/1',
  packHash: 'f'.repeat(64),
  cohortId: basis.cohortId,
  split: 'test',
  holdout: true,
}
const packet: RegisteredWorkloadResultPacket = {
  binding: {
    ...basis,
    format: 'workload-result-binding',
    version: 1,
    serviceId: dataset.serviceId,
    unit: 'item',
    result: basis.resultBinding.result,
    sourceHash: dataset.sourceHash,
    sourceRevisionId: uid(40),
    sourceContext: {
      scope: 'organization',
      organizationId: basis.organizationId,
      dataMode: basis.dataMode,
    },
    target,
    targetHash: 'd'.repeat(64),
    metadataHash: 'c'.repeat(64),
    rightsRevisionId: uid(41),
    rightsHash: 'a'.repeat(64),
    sourceStateRevisionId: uid(42),
    checkedAt: period.end,
    applicability: 'direct',
    reasonCodes: [],
  },
  applicability: 'direct',
  quality: {
    status: 'calculated',
    value: '1',
    metric: 'joint_quality_slo_pass_rate',
    scope: 'measured_subset',
    confidence: 'assumed',
  },
  metadata: {
    ...target,
    format: 'registered-workload-result-metadata',
    version: 1,
    sourceHash: dataset.sourceHash,
    sampleMethod: 'full_population',
    sampleCount: '100',
    missingCount: '0',
    languages: ['ko'],
    capabilities: [],
    contextTokens: 16000,
    maximumE2eMs: '1000',
    qualityScoreThreshold: '0.9',
    basis: 'synthetic',
  },
  counts: { evaluated: '100', jointPassed: '100', missing: '0' },
  checks: (['quality', 'slo', 'capability', 'policy'] as const).map((condition) => ({
    condition,
    state: 'pass',
    basis: 'synthetic',
    reason: '고정 합성 측정',
  })),
  missingConditions: [],
  reasonCodes: [],
  provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
}
const declaration: RegisteredSupplyChainScenario = {
  format: 'registered-supply-chain-scenario',
  version: 1,
  caseRevisionId: uid(4),
  alternativeRevisionId: uid(8),
  requirementRevisionId: uid(21),
  applicabilityRevisionId: uid(43),
  mode: 'realtime',
  demand: '100',
  hours: '3',
  configuration: {
    modelKey: basis.modelKey,
    engineKey: basis.engineKey,
    precisionKey: basis.precisionKey,
    inputTokens: basis.inputTokens,
    outputTokens: basis.outputTokens,
    concurrency: basis.concurrency,
    configurationHash: target.configurationHash,
  },
  probe: { observedPeriod: { ...period, end: '2026-11-01T03:00:00Z' }, replicas: 1 },
  topology: {
    physicalChipsPerReplica: 1,
    physicalChipIds: ['chip-a'],
    rentalChipBundle: 4,
    minimumCommittedChips: 0,
    minimumRentalHours: '1',
    allocatedPhysicalChips: 4,
    recipeFits: true,
  },
  deadline: null,
  failureDomainKeys: ['region-a'],
  reserveFailureDomainKeys: ['region-a'],
}
const evidence: EnterpriseEvidenceRevision = {
  ...metadata(44, 45),
  context: {
    scope: 'organization',
    organizationId: basis.organizationId,
    dataMode: basis.dataMode,
  },
  sourceRevisionId: uid(46),
  captureRevisionId: uid(47),
  rightsRevisionId: uid(48),
  provenance: packet.provenance,
  obtainedBy: 'measured',
  method: 'registered-supply-chain-scenario/1',
  population: basis.populationId,
  measurementBoundary: 'one_replica_complete_lifecycle',
  originalUnit: 'item',
  completeness: 'complete',
  missingScope: null,
  referenceRevisionId: null,
}
const observedDataset: MeasurementDatasetRevision = {
  ...dataset,
  period,
  workloadResultMetadata: packet.metadata!,
  completeness: { kind: 'complete' },
  cohort: { ...dataset.cohort, closed: true, basis: 'cohort_complete', observedUntil: period.end },
  records: [{ ...outcomeRow(), occurredAt: '2026-11-01T00:00:00Z' }],
}
const input = (): RegisteredScenarioCapacityInput => ({
  scenarioId: evidence.id,
  declaration,
  sourceHash: 'f'.repeat(64),
  sourceRef: {
    scope: 'organization',
    organizationId: basis.organizationId,
    dataMode: basis.dataMode,
    dataType: 'synthetic_fixture',
    revisionId: evidence.id,
    applicabilityRevisionId: declaration.applicabilityRevisionId,
  },
  evidence,
  basis,
  packet,
  dataset: observedDataset,
  deadlineRequirement: null,
})
const row = (value: RegisteredScenarioCapacityInput) =>
  projectRegisteredScenarioCapacity(value).evaluation.alternatives[0]!

describe('등록 선언안의 관측 근거와 계획 공급 구간', () => {
  it('공개 가격이 없어도 고정 회사 API 대안·등록 결과·구성 hash를 대사하며 다른 타입·구성·누락 결과는 승격하지 않습니다', () => {
    const alternative = {
      id: declaration.alternativeRevisionId,
      changeType: 'api' as const,
      workloadResultBindings: [packet.binding!],
      requirementRevisionId: packet.binding!.requirementRevisionId,
      outcomeDefinitionRevisionId: packet.binding!.definitionRevisionId,
    }
    const registered = {
      alternative,
      declaration: { ...declaration, supplyKind: 'model_endpoint' as const, topology: null },
      packet,
      evidence,
      configurationHash: declaration.configuration.configurationHash,
    }
    expect(isRegisteredCompanyApiScenario(registered)).toBe(true)
    for (const changed of [
      { ...registered, alternative: { ...alternative, changeType: 'self_hosted' as const } },
      {
        ...registered,
        declaration: { ...registered.declaration, supplyKind: 'gpu_recipe' as const },
      },
      { ...registered, configurationHash: '9'.repeat(64) },
      { ...registered, packet: null },
      { ...registered, alternative: { ...alternative, workloadResultBindings: [] } },
      {
        ...registered,
        packet: { ...packet, metadata: { ...packet.metadata!, configurationHash: '9'.repeat(64) } },
      },
      {
        ...registered,
        evidence: {
          ...evidence,
          provenance: { sourceKind: 'official_price' as const, syntheticDependency: false },
        },
      },
    ])
      expect(isRegisteredCompanyApiScenario(changed)).toBe(false)
    const unknownQuality = {
      ...packet,
      quality: { status: 'unknown' as const, reasonCode: 'QUALITY_NOT_CONFIRMED' },
      checks: packet.checks.map((check) =>
        check.condition === 'quality'
          ? { ...check, state: 'unknown' as const, basis: 'unknown' as const }
          : check,
      ),
    }
    expect(isRegisteredCompanyApiScenario({ ...registered, packet: unknownQuality })).toBe(true)
    const pending = row({
      ...input(),
      declaration: registered.declaration,
      packet: unknownQuality,
      modelEndpointConfirmed: true,
    })
    expect(pending.sizing.status).toBe('not_applicable')
    expect(pending.executionEligible).toBe(false)
  })
  it('고정 model endpoint의 API 선언만 GPU capacity를 비적용하며 누락 GPU 구성은 unknown으로 남깁니다', () => {
    const endpoint = row({
      ...input(),
      declaration: { ...declaration, supplyKind: 'model_endpoint', topology: null },
      modelEndpointConfirmed: true,
    })
    expect(endpoint.sizing.status).toBe('not_applicable')
    const gpu = row({
      ...input(),
      declaration: { ...declaration, supplyKind: 'gpu_recipe', topology: null },
      modelEndpointConfirmed: false,
    })
    expect(gpu.sizing.status).toBe('unknown')
    const unresolved = row({
      ...input(),
      declaration: { ...declaration, supplyKind: 'model_endpoint', topology: null },
      modelEndpointConfirmed: false,
    })
    expect(unresolved.sizing.status).toBe('unknown')
  })
  it('저장 capture를 폐쇄 형식으로 복원하고 임의 solver 점수·가격 필드는 거부합니다', () => {
    expect(parseRegisteredSupplyChainScenario(JSON.parse(JSON.stringify(declaration)))).toEqual(
      declaration,
    )
    for (const extra of [
      { ...declaration, score: '100' },
      { ...declaration, configuration: { ...declaration.configuration, tokenPerSecond: '100' } },
      { ...declaration, version: 2 },
      { ...declaration, topology: { ...declaration.topology, physicalChipsPerReplica: 1.5 } },
    ])
      expect(() => parseRegisteredSupplyChainScenario(extra)).toThrow()
  })
  it('3시간에 100건인 실제 단일 replica 관측을 3시간 계획에 연결하며 이중 반올림으로 2 replica를 만들지 않습니다', () => {
    const result = projectRegisteredScenarioCapacity(input())
    expect(result).toMatchObject({
      scenarioId: evidence.id,
      alternativeRevisionId: uid(8),
      sourceHash: 'f'.repeat(64),
      sourceRef: input().sourceRef,
      costs: null,
    })
    expect(result.evaluation.alternatives[0]?.sizing).toMatchObject({
      status: 'calculated',
      requiredReplicas: '1',
      provisionedPhysicalChips: '4',
    })
    expect(result.evaluation.inputManifest.alternatives[0]?.capacity?.goodput).toMatchObject({
      representation: 'per_replica_period',
      quantity: '100',
      jointBasis: 'direct_joint',
    })
    expect(
      Object.keys(
        result.evaluation.inputManifest.alternatives[0]?.capacity?.allocationContext ?? {},
      ).sort(),
    ).toEqual(
      [
        'organizationId',
        'dataMode',
        'serviceKey',
        'period',
        'populationId',
        'cohortId',
        'configurationKey',
        'definitionKey',
        'unit',
      ].sort(),
    )
  })
  it('계획 6시간을 관측 분모로 소급하지 않고 실제 3시간 측정에 대한 조건부 투영으로 보존합니다', () => {
    const result = projectRegisteredScenarioCapacity({
      ...input(),
      declaration: { ...declaration, hours: '6', demand: '201' },
    })
    expect(result.evaluation.inputManifest.alternatives[0]?.capacity?.goodput.quantity).toBe('200')
    expect(result.evaluation.alternatives[0]?.sizing.requiredReplicas).toBe('2')
  })
  it('3시간에 공동 합격 1건을 1시간 계획으로 투영해 필요한 3 replica를 소수 반올림 때문에 4개로 올리지 않습니다', () => {
    const one = {
      ...packet,
      counts: { evaluated: '1', jointPassed: '1', missing: '0' },
      metadata: { ...packet.metadata!, sampleCount: '1' },
    }
    const result = row({
      ...input(),
      packet: one,
      declaration: {
        ...declaration,
        demand: '1',
        hours: '1',
        topology: { ...declaration.topology!, rentalChipBundle: 1, allocatedPhysicalChips: 3 },
      },
    })
    expect(result.sizing.requiredReplicas).toBe('3')
    expect(result.sizing.provisionedPhysicalChips).toBe('3')
    expect(result.allocation.state).toBe('pass')
  })
  it.each([null, { ...declaration.probe!, replicas: 2 }])(
    '관측 구간 또는 단일 replica 근거가 없으면 회사 goodput을 만들지 않습니다',
    (probe) => {
      expect(row({ ...input(), declaration: { ...declaration, probe } }).sizing.status).toBe(
        'unknown',
      )
    },
  )
  it('sampled·누락·다른 구성 결과를 동일 등록 구성의 direct goodput으로 바꾸지 않습니다', () => {
    for (const changed of [
      { ...packet, counts: { ...packet.counts!, missing: '1' } },
      { ...packet, metadata: { ...packet.metadata!, sampleMethod: 'sampled' as const } },
      { ...packet, metadata: { ...packet.metadata!, configurationHash: '9'.repeat(64) } },
    ]) {
      expect(row({ ...input(), packet: changed }).sizing.status).toBe('unknown')
    }
  })
  it('관측 count 0은 확인된 0으로 보존하며 누락 count는 null 상태로 남깁니다', () => {
    expect(
      row({
        ...input(),
        packet: {
          ...packet,
          metadata: { ...packet.metadata!, sampleCount: '0' },
          counts: { evaluated: '0', jointPassed: '0', missing: '0' },
        },
        dataset: {
          ...observedDataset,
          records: [],
          cohort: { ...observedDataset.cohort, expectedPopulationCount: '0' },
        },
      }).sizing.reasonCode,
    ).toBe('ZERO_CAPACITY')
    expect(row({ ...input(), packet: { ...packet, counts: null } }).sizing.status).toBe('unknown')
  })
  it('빈 full-population의 합격률 분모가 미확인이어도 확인한 관측 0을 null로 바꾸거나 QA pass로 승격하지 않습니다', () => {
    const emptyPacket: RegisteredWorkloadResultPacket = {
      ...packet,
      quality: { status: 'unknown', reasonCode: 'ZERO_EVALUATED_DENOMINATOR' },
      counts: { evaluated: '0', jointPassed: '0', missing: '0' },
      metadata: { ...packet.metadata!, sampleCount: '0' },
      checks: packet.checks.map((check) =>
        check.condition === 'quality'
          ? { ...check, state: 'unknown', basis: 'unknown', reason: '빈 분모' }
          : check,
      ),
    }
    const result = projectRegisteredScenarioCapacity({
      ...input(),
      packet: emptyPacket,
      dataset: {
        ...observedDataset,
        records: [],
        cohort: { ...observedDataset.cohort, expectedPopulationCount: '0' },
      },
    })
    expect(result.evaluation.inputManifest.alternatives[0]?.capacity?.goodput.quantity).toBe('0')
    expect(result.evaluation.alternatives[0]?.sizing.reasonCode).toBe('ZERO_CAPACITY')
    expect(result.evaluation.alternatives[0]?.eligibility).toBe('pending_validation')
    expect(result.evaluation.alternatives[0]?.executionEligible).toBe(false)
  })
  it('median 지연을 p99 종단 기한으로 승격하지 않습니다', () => {
    const result = row({
      ...input(),
      deadlineRequirement: { statistic: 'p99', limitMs: '1000' },
      declaration: {
        ...declaration,
        deadline: { statistic: 'median', valueMs: '10', coverage: 'complete_lifecycle' },
      },
    })
    expect(result.deadline.state).toBe('unknown')
    expect(result.executionEligible).toBe(false)
  })
  it('관측 자료를 포함하지 않는 잘못된 probe 구간을 계획 가정으로 보완하지 않습니다', () => {
    const result = row({
      ...input(),
      declaration: {
        ...declaration,
        probe: {
          replicas: 1,
          observedPeriod: { ...period, start: '2026-11-01T02:00:00Z', end: '2026-11-01T03:00:00Z' },
        },
      },
    })
    expect(result.sizing.status).toBe('unknown')
  })
})
