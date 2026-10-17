import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  alternativeRevisionSchema,
  serializeAlternativeRevision,
  computeAlternativeRevisionHash,
} from '@/infrastructure/persistence/decision-case-schema'
import { measurementDatasetRevisionSchema } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { workloadResultMetadataSchema } from '@/infrastructure/persistence/workload-result-binding-schema'
import { measurementDataset, outcomeRow } from '../../../support/enterprise-measurements'
import { makeAlternative, decisionScope, uid } from '../../domain/enterprise/decision-fixtures'
import type { WorkloadResultBinding } from '@/domain/enterprise/workload-result-binding'

const metadata = {
  format: 'registered-workload-result-metadata',
  version: 1,
  sourceHash: 'a'.repeat(64),
  configurationKey: 'config-1',
  configurationHash: 'b'.repeat(64),
  cohortId: 'cohort-1',
  packRevisionId: 'rubric/1',
  packHash: 'c'.repeat(64),
  split: 'test',
  holdout: true,
  sampleMethod: 'sampled',
  sampleCount: '1',
  missingCount: '0',
  languages: ['ko'],
  capabilities: ['tool_calling'],
  contextTokens: 16000,
  maximumE2eMs: '1000',
  qualityScoreThreshold: '0.9',
  basis: 'observed',
}

describe('등록 결과의 strict 저장 호환', () => {
  it('구형 대안·dataset에 metadata와 binding 기본값을 주입하지 않습니다', () => {
    const previous = alternativeRevisionSchema.parse(makeAlternative(10))
    expect(previous).not.toHaveProperty('workloadResultBindings')
    const serialized = serializeAlternativeRevision(previous)
    const document = Object.fromEntries(
      Object.entries(serialized).filter(([key]) => key !== 'payloadHash'),
    )
    expect(computeAlternativeRevisionHash(previous)).toBe(
      createHash('sha256').update(canonicalJson(document)).digest('hex'),
    )
    const dataset = measurementDataset([outcomeRow()])
    expect(measurementDatasetRevisionSchema.parse(dataset)).toEqual(dataset)
    expect(
      measurementDatasetRevisionSchema.parse({ ...dataset, workloadResultMetadata: metadata }),
    ).toEqual({ ...dataset, workloadResultMetadata: metadata })
  })
  it('자유 점수·미래 버전·alias·잘못된 고정 hash·표본과 누락 수를 거부합니다', () => {
    expect(workloadResultMetadataSchema.parse(metadata)).toEqual(metadata)
    for (const change of [
      { qualityScore: '1' },
      { version: 2 },
      { configurationKey: 'latest' },
      { configurationHash: 'x' },
      { missingCount: '-1' },
      { sampleCount: '0.5' },
    ])
      expect(workloadResultMetadataSchema.safeParse({ ...metadata, ...change }).success).toBe(false)
  })
  it('새 binding은 원값을 왕복 보존하고 조직·요구·중복·target hash 위조를 거부합니다', () => {
    const previous = makeAlternative(10)
    const target = {
      configurationKey: metadata.configurationKey,
      configurationHash: metadata.configurationHash,
      packRevisionId: metadata.packRevisionId,
      packHash: metadata.packHash,
      cohortId: metadata.cohortId,
      split: metadata.split,
      holdout: metadata.holdout,
    }
    const binding: WorkloadResultBinding = {
      ...decisionScope,
      format: 'workload-result-binding',
      version: 1,
      definitionRevisionId: uid(20),
      definitionHash: 'a'.repeat(64),
      requirementRevisionId: uid(21),
      requirementHash: 'b'.repeat(64),
      serviceId: uid(1),
      period: previous.period,
      populationId: previous.outcome.quantity.populationId,
      unit: 'item',
      result: { kind: 'dataset', revisionId: uid(200), payloadHash: 'c'.repeat(64) },
      sourceHash: metadata.sourceHash,
      sourceRevisionId: uid(203),
      sourceContext: { ...decisionScope, scope: 'organization' },
      target,
      targetHash: createHash('sha256').update(canonicalJson(target)).digest('hex'),
      metadataHash: 'd'.repeat(64),
      rightsRevisionId: uid(201),
      rightsHash: 'e'.repeat(64),
      sourceStateRevisionId: uid(202),
      checkedAt: '2026-10-13T00:00:00Z',
      applicability: 'direct',
      reasonCodes: [],
    }
    const next = { ...previous, workloadResultBindings: [binding] }
    expect(alternativeRevisionSchema.parse(serializeAlternativeRevision(next))).toEqual(next)
    expect(computeAlternativeRevisionHash(next)).not.toBe(computeAlternativeRevisionHash(previous))
    for (const changes of [
      { organizationId: uid(999) },
      { requirementRevisionId: uid(999) },
      { targetHash: 'f'.repeat(64) },
      { metadataHash: null },
    ])
      expect(
        alternativeRevisionSchema.safeParse({
          ...previous,
          workloadResultBindings: [{ ...binding, ...changes }],
        }).success,
      ).toBe(false)
    expect(
      alternativeRevisionSchema.safeParse({
        ...previous,
        workloadResultBindings: [binding, binding],
      }).success,
    ).toBe(false)
  })
})
