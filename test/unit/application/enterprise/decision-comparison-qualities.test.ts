import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { evaluateFixedDecisionWorkflow } from '@/application/enterprise/use-cases/evaluate-decision-workflow'
import { decisionComparisonGraphs } from '@/application/enterprise/mappers/decision-comparison-graphs'
import type { FixedDecisionServiceQualityView } from '@/application/enterprise/dtos/decision-service-quality'
import {
  caseRevision,
  decisionScope,
  makeAlternative,
  uid,
} from '../../domain/enterprise/decision-fixtures'

async function fixture() {
  const alternatives = [makeAlternative(6), makeAlternative(8), makeAlternative(10)]
  const document = await evaluateFixedDecisionWorkflow(
    {
      caseRevision: { ...caseRevision, alternativeRevisionIds: alternatives.map((a) => a.id) },
      alternatives,
      tcaInputs: [],
    },
    { sha256Hex: async (value) => createHash('sha256').update(value).digest('hex') },
  )
  const record = {
    ...decisionScope,
    id: uid(90),
    caseRevisionId: caseRevision.id,
    document,
    createdAt: '2026-10-12T00:00:00Z',
    createdBy: uid(101),
  }
  const quality = (
    alternative: number,
    value: string,
    passed: string,
  ): FixedDecisionServiceQualityView => ({
    result: {
      alternativeRevisionId: uid(alternative),
      status: 'calculated',
      value,
      metric: 'joint_quality_slo_pass_rate',
      scope: 'measured_subset',
      reasonCodes: ['SAMPLE_SCOPE_ONLY', 'SYNTHETIC_DEPENDENCY'],
      syntheticDependency: true,
      confidence: 'assumed',
      counts: {
        population: '10000',
        eligible: '1000',
        missing: '0',
        completed: '1000',
        evaluated: '1000',
        jointPassed: passed,
      },
      sampleMethod: 'synthetic_sample',
      populationOutcome: 'not_derived',
      constraintAssessment: 'not_derived',
      manifest: {
        policyVersion: 'decision-service-quality/1',
        binding: null,
        serviceId: uid(1),
        serviceRevisionId: uid(2),
        period: caseRevision.period,
        inputSnapshotHash: `${alternative}`.padStart(64, '0'),
        facts: [],
      },
    },
    sourceBasis: null,
    fixedSources: {
      workflowEvaluationId: record.id,
      workflowFingerprint: document.fingerprint,
      tcaEvaluationId: uid(alternative + 100),
      tcaFingerprint: `${alternative}`.padStart(64, '0'),
      ledgerRevisionId: uid(alternative + 200),
      ledgerHash: 'a'.repeat(64),
      definitionHash: 'b'.repeat(64),
      requirementHash: 'c'.repeat(64),
    },
    persisted: false,
  })
  const qualities = [quality(6, '0.96', '960'), quality(8, '0.955', '955')]
  const fixed = {
    ...record,
    document: {
      ...document,
      result: {
        ...document.result,
        inputManifest: {
          ...document.result.inputManifest,
          tcaInputs: qualities.map((q) => ({
            alternativeRevisionId: q.result.alternativeRevisionId,
            runId: q.fixedSources.tcaEvaluationId,
            fingerprint: q.fixedSources.tcaFingerprint,
            inputHash: 'a'.repeat(64),
            resultHash: 'b'.repeat(64),
            engineVersion: 'tca/1',
            engineArtifactHash: null,
            policyVersion: 'tca-recognition/1',
            boundaryRevisionId: uid(220),
            boundaryHash: 'c'.repeat(64),
          })),
        },
      },
    },
  }
  return { record: fixed, qualities }
}

describe('대안별 고정 품질과 비용 비교', () => {
  it('960/1000·955/1000·미확인을 각 대안의 그래프와 표에 같은 값으로 전달합니다', async () => {
    const { record, qualities } = await fixture()
    const result = decisionComparisonGraphs(record, qualities)
    expect(result.table.map((p) => p.quality.value)).toEqual(['0.96', '0.955', null])
    expect(result.graphs[1]!.points).toEqual(result.table)
    expect(result.table[1]!.quality.measurement?.counts?.jointPassed).toBe('955')
    expect(result.table[2]!.quality.measurement).toBeNull()
    expect(result.selectionRecommended).toBe(false)
    expect(result.table[0]!.quality.measurement?.populationOutcome).toBe('not_derived')
  })
  it('동일 대안의 중복 품질과 다른 대안의 TCA 원천을 거부합니다', async () => {
    const { record, qualities } = await fixture()
    expect(() => decisionComparisonGraphs(record, [qualities[0]!, qualities[0]!])).toThrow()
    expect(() =>
      decisionComparisonGraphs(record, [
        { ...qualities[1]!, fixedSources: qualities[0]!.fixedSources },
      ]),
    ).toThrow()
    expect(() =>
      decisionComparisonGraphs(record, [
        { ...qualities[0]!, result: { ...qualities[0]!.result, alternativeRevisionId: uid(999) } },
      ]),
    ).toThrow()
  })
})
