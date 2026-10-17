import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { resolveRegisteredWorkloadResult } from '@/application/enterprise/registered-workload-result'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { WorkloadResultMetadata } from '@/domain/enterprise/workload-result-binding'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import {
  measurementDataset,
  measurementDefinition,
  measurementRequirement,
  outcomeRow,
} from '../../../support/enterprise-measurements'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const metadata: WorkloadResultMetadata = {
  format: 'registered-workload-result-metadata',
  version: 1,
  sourceHash: 'a'.repeat(64),
  configurationKey: 'api-model-a',
  configurationHash: 'b'.repeat(64),
  cohortId: 'cohort-1',
  packRevisionId: 'support-rubric/1',
  packHash: 'c'.repeat(64),
  split: 'test',
  holdout: true,
  sampleMethod: 'full_population',
  sampleCount: '1',
  missingCount: '0',
  languages: ['ko'],
  capabilities: ['tool_calling'],
  contextTokens: 16000,
  maximumE2eMs: '1000',
  qualityScoreThreshold: '0.9',
  basis: 'observed',
}
const target = {
  configurationKey: metadata.configurationKey,
  configurationHash: metadata.configurationHash,
  packRevisionId: metadata.packRevisionId,
  packHash: metadata.packHash,
  cohortId: 'cohort-1',
  split: 'test',
  holdout: true,
}
const rights: EnterpriseSourceRightsRevision = {
  id: uid(30),
  entityId: uid(31),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2026-11-01T00:00:00Z',
  createdBy: uid(32),
  sourceKind: 'telemetry',
  sourceRevisionId: uid(34),
  checkedAt: '2026-11-01T00:00:00Z',
  evidenceLocation: 'document:source-terms/1',
  validFrom: null,
  validUntil: null,
  attribution: null,
  restrictions: [],
  permissions: {
    read: 'allowed',
    store: 'allowed',
    process: 'allowed',
    internal_report: 'allowed',
    external_report: 'denied',
    redistribute: 'denied',
  },
}
async function input() {
  const dataset = { ...measurementDataset([outcomeRow()]), workloadResultMetadata: metadata }
  dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
  const currentRights = { ...rights, payloadHash: await enterpriseRevisionHash(rights, hasher) }
  return {
    scope: { organizationId: dataset.organizationId, dataMode: dataset.dataMode },
    definition: {
      ...measurementDefinition,
      payloadHash: await enterpriseRevisionHash(measurementDefinition, hasher),
    },
    requirement: {
      ...measurementRequirement,
      payloadHash: await enterpriseRevisionHash(measurementRequirement, hasher),
    },
    target,
    resolved: {
      kind: 'dataset' as const,
      dataset,
      sourceImport: {
        id: dataset.sourceImportId,
        sourceHash: dataset.sourceHash,
        sourceRevisionId: rights.sourceRevisionId,
        workloadResultMetadata: metadata,
      },
      currentRights,
      currentSourceState: 'available' as const,
      sourceStateRevisionId: uid(33),
    },
    at: '2026-11-01T00:00:00Z',
  }
}

describe('등록 업무 결과의 동등성', () => {
  it('같은 등록 결과·정의·구성·cohort의 직접 joint와 metadata 고정 hash를 반환합니다', async () => {
    const result = await resolveRegisteredWorkloadResult(hasher, await input())
    expect(result).toMatchObject({
      applicability: 'direct',
      quality: { status: 'calculated', value: '1', confidence: 'observed' },
    })
    expect(result.binding).toMatchObject({
      result: { kind: 'dataset' },
      metadataHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    })
  })
  it('다른 구성·집단·split과 새 SLO 한도의 결과를 동일한 업무 합격 근거로 만들지 않습니다', async () => {
    for (const change of [
      { configurationHash: 'd'.repeat(64) },
      { cohortId: 'other' },
      { split: 'training' },
    ]) {
      const value = await input()
      const result = await resolveRegisteredWorkloadResult(hasher, {
        ...value,
        target: { ...value.target, ...change },
      })
      expect(result.applicability).toBe('incompatible')
      expect(result.quality.status).toBe('unknown')
    }
    const value = await input()
    const requirement = { ...value.requirement, maximumE2eMs: '500' }
    requirement.payloadHash = await enterpriseRevisionHash(requirement, hasher)
    const result = await resolveRegisteredWorkloadResult(hasher, { ...value, requirement })
    expect(result.quality.status).toBe('unknown')
    expect(result.applicability).not.toBe('direct')
    expect(result.counts).toMatchObject({ evaluated: '1', jointPassed: '1' })
  })
  it('등록 metadata가 없으면 제한을 반환하고 임의 품질을 채우지 않습니다', async () => {
    const value = await input()
    const dataset = { ...measurementDataset([outcomeRow()]) }
    dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
    const sourceImport = {
      id: dataset.sourceImportId,
      sourceHash: dataset.sourceHash,
      sourceRevisionId: rights.sourceRevisionId,
    }
    const result = await resolveRegisteredWorkloadResult(hasher, {
      ...value,
      resolved: { ...value.resolved, dataset, sourceImport },
    })
    expect(result).toMatchObject({ applicability: 'unknown', quality: { status: 'unknown' } })
  })
  it('같은 집단의 직접 joint 집계는 누락을 보존한 측정 부분으로만 계산합니다', async () => {
    const value = await input()
    const row = {
      kind: 'quality' as const,
      evaluationStage: 'joint_quality_slo' as const,
      sourceRecordKey: 'quality-1',
      serviceId: measurementDefinition.serviceId,
      definitionRevisionId: measurementDefinition.id,
      populationId: measurementDefinition.populationId,
      period: measurementDefinition.period,
      occurredAt: '2026-11-01T00:00:00Z',
      populationCount: '10',
      eligibleCount: '10',
      missingCount: '2',
      qualityPassedCount: '6',
      sloPassedCount: '7',
      jointPassedCount: '5',
      jointBasis: 'direct_joint' as const,
      sampleMethod: 'sampled' as const,
    }
    const partialMetadata = {
      ...metadata,
      sampleMethod: 'sampled' as const,
      sampleCount: '8',
      missingCount: '2',
    }
    const dataset = {
      ...value.resolved.dataset,
      measurementKind: 'quality' as const,
      records: [row],
      workloadResultMetadata: partialMetadata,
      completeness: {
        kind: 'partial' as const,
        missingScope: '2건 판정 누락',
        excludedRecordKeys: [],
      },
      cohort: { ...value.resolved.dataset.cohort, expectedPopulationCount: '10' },
    }
    dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
    const result = await resolveRegisteredWorkloadResult(hasher, {
      ...value,
      resolved: {
        ...value.resolved,
        dataset,
        sourceImport: { ...value.resolved.sourceImport, workloadResultMetadata: partialMetadata },
      },
    })
    expect(result.quality).toMatchObject({
      status: 'calculated',
      value: '0.625',
      scope: 'measured_subset',
    })
    expect(result.missingConditions.length).toBeGreaterThan(0)
  })
  it('개별 최소 점수와 합격률을 섞지 않으며 명시 rate 기준이 있을 때만 적격성을 비교합니다', async () => {
    const value = await input()
    const requirement = { ...value.requirement, minimumQualityScore: '0.8' }
    requirement.payloadHash = await enterpriseRevisionHash(requirement, hasher)
    const resultMetadata = { ...metadata, qualityScoreThreshold: '0.8', sampleCount: '4' }
    const row = {
      kind: 'quality' as const,
      evaluationStage: 'joint_quality_slo' as const,
      sourceRecordKey: 'quality-rate-1',
      serviceId: value.definition.serviceId,
      definitionRevisionId: value.definition.id,
      populationId: value.definition.populationId,
      period: value.definition.period,
      occurredAt: value.at,
      populationCount: '4',
      eligibleCount: '4',
      missingCount: '0',
      qualityPassedCount: '3',
      sloPassedCount: '3',
      jointPassedCount: '3',
      jointBasis: 'direct_joint' as const,
      sampleMethod: 'full_population' as const,
    }
    const dataset = {
      ...value.resolved.dataset,
      measurementKind: 'quality' as const,
      records: [row],
      workloadResultMetadata: resultMetadata,
      cohort: { ...value.resolved.dataset.cohort, expectedPopulationCount: '4' },
    }
    dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
    const resolved = {
      ...value.resolved,
      dataset,
      sourceImport: { ...value.resolved.sourceImport, workloadResultMetadata: resultMetadata },
    }
    const withoutRates = await resolveRegisteredWorkloadResult(hasher, {
      ...value,
      requirement,
      resolved,
    })
    expect(withoutRates.quality).toMatchObject({
      status: 'calculated',
      value: '0.75',
      scope: 'measured_subset',
    })
    expect(withoutRates.checks.find((check) => check.condition === 'quality')?.state).toBe(
      'unknown',
    )
    expect(withoutRates.checks.find((check) => check.condition === 'slo')?.state).toBe('unknown')
    const explicit = {
      ...requirement,
      supplyChain: {
        format: 'workload-supply-chain-requirement' as const,
        version: 1 as const,
        languages: [],
        capabilities: [],
        minimumContextTokens: null,
        minimumQualityPassRate: '0.7',
        minimumSloPassRate: '0.7',
        policy: {
          processingRegions: [],
          storageRegions: [],
          maximumRetentionDays: null,
          allowsTraining: null,
          requiresTenantIsolation: false,
          allowedLicenses: [],
        },
      },
    }
    explicit.payloadHash = await enterpriseRevisionHash(explicit, hasher)
    const withRates = await resolveRegisteredWorkloadResult(hasher, {
      ...value,
      requirement: explicit,
      resolved,
    })
    expect(withRates.checks.find((check) => check.condition === 'quality')?.state).toBe('pass')
    expect(withRates.checks.find((check) => check.condition === 'slo')?.state).toBe('pass')
  })
  it('다른 QA 점수 한도를 같은 업무 합격 근거로 바꾸지 않습니다', async () => {
    const value = await input()
    const different = { ...metadata, qualityScoreThreshold: '0.7' }
    const dataset = { ...value.resolved.dataset, workloadResultMetadata: different }
    dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
    const result = await resolveRegisteredWorkloadResult(hasher, {
      ...value,
      resolved: {
        ...value.resolved,
        dataset,
        sourceImport: { ...value.resolved.sourceImport, workloadResultMetadata: different },
      },
    })
    expect(result.quality.status).toBe('unknown')
    expect(result.applicability).not.toBe('direct')
    expect(result.counts).toMatchObject({ evaluated: '1', jointPassed: '1' })
    expect(result.missingConditions).toContain('QUALITY_SCORE_THRESHOLD_MISMATCH')
  })
  it('요구보다 많은 시도와 시도 내역 없는 집계를 더 좁은 한도의 직접 결과로 재사용하지 않습니다', async () => {
    const value = await input()
    const requirement = { ...value.requirement, maximumAttempts: 2 }
    requirement.payloadHash = await enterpriseRevisionHash(requirement, hasher)
    const aggregate = {
      kind: 'quality' as const,
      evaluationStage: 'joint_quality_slo' as const,
      sourceRecordKey: 'quality-attempt-1',
      serviceId: value.definition.serviceId,
      definitionRevisionId: value.definition.id,
      populationId: value.definition.populationId,
      period: value.definition.period,
      occurredAt: value.at,
      populationCount: '1',
      eligibleCount: '1',
      missingCount: '0',
      qualityPassedCount: '1',
      sloPassedCount: '1',
      jointPassedCount: '1',
      jointBasis: 'direct_joint' as const,
      sampleMethod: 'full_population' as const,
    }
    for (const rows of [[outcomeRow({ attemptNo: 3 })], [aggregate]]) {
      const dataset = {
        ...value.resolved.dataset,
        measurementKind: rows[0]?.kind === 'quality' ? ('quality' as const) : ('outcome' as const),
        records: rows,
      }
      dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
      const result = await resolveRegisteredWorkloadResult(hasher, {
        ...value,
        requirement,
        resolved: { ...value.resolved, dataset },
      })
      expect(result.applicability).not.toBe('direct')
      expect(result.quality.status).toBe('unknown')
      expect(result.counts).toMatchObject({ evaluated: '1', jointPassed: '1' })
      expect(result.missingConditions).toContain('ATTEMPT_LIMIT_NOT_CONFIRMED')
    }
    const confirmed = await resolveRegisteredWorkloadResult(hasher, { ...value, requirement })
    expect(confirmed.applicability).toBe('direct')
    expect(confirmed.quality.status).toBe('calculated')
  })
  it('전체 모집단 이름만으로 부족한 root와 eligible 범위를 전체 관측으로 승격하지 않습니다', async () => {
    const value = await input()
    const aggregate = {
      kind: 'quality' as const,
      evaluationStage: 'joint_quality_slo' as const,
      sourceRecordKey: 'quality-coverage-1',
      serviceId: value.definition.serviceId,
      definitionRevisionId: value.definition.id,
      populationId: value.definition.populationId,
      period: value.definition.period,
      occurredAt: value.at,
      populationCount: '10',
      eligibleCount: '8',
      missingCount: '0',
      qualityPassedCount: '8',
      sloPassedCount: '8',
      jointPassedCount: '8',
      jointBasis: 'direct_joint' as const,
      sampleMethod: 'full_population' as const,
    }
    for (const rows of [[outcomeRow()], [aggregate]]) {
      const resultMetadata = { ...metadata, sampleCount: rows[0]?.kind === 'quality' ? '8' : '1' }
      const dataset = {
        ...value.resolved.dataset,
        measurementKind: rows[0]?.kind === 'quality' ? ('quality' as const) : ('outcome' as const),
        records: rows,
        workloadResultMetadata: resultMetadata,
        cohort: { ...value.resolved.dataset.cohort, expectedPopulationCount: '10' },
      }
      dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
      const result = await resolveRegisteredWorkloadResult(hasher, {
        ...value,
        resolved: {
          ...value.resolved,
          dataset,
          sourceImport: { ...value.resolved.sourceImport, workloadResultMetadata: resultMetadata },
        },
      })
      expect(result.quality).toMatchObject({
        status: 'calculated',
        value: '1',
        scope: 'measured_subset',
      })
      expect(result.missingConditions).toContain('MEASURED_SUBSET_ONLY')
    }
  })
  it('현재 권리 회수·효력 만료·원 hash 위조는 계산 전에 차단합니다', async () => {
    const value = await input()
    for (const change of [
      { permissions: { ...rights.permissions, process: 'denied' as const } },
      { validUntil: value.at },
    ]) {
      const currentRights = { ...rights, ...change }
      currentRights.payloadHash = await enterpriseRevisionHash(currentRights, hasher)
      const result = await resolveRegisteredWorkloadResult(hasher, {
        ...value,
        resolved: { ...value.resolved, currentRights },
      })
      expect(result).toMatchObject({ binding: null, quality: { status: 'unknown' } })
    }
    await expect(
      resolveRegisteredWorkloadResult(hasher, {
        ...value,
        resolved: {
          ...value.resolved,
          dataset: { ...value.resolved.dataset, payloadHash: 'e'.repeat(64) },
        },
      }),
    ).rejects.toThrow()
  })
})
