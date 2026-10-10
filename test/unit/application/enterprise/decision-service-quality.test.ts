import { describe, expect, it } from 'vitest'
import {
  deriveDecisionServiceQuality,
  type DecisionServiceQualityInput,
} from '@/application/enterprise/derive-decision-service-quality'
import {
  measurementDefinition,
  measurementRequirement,
} from '../../../support/enterprise-measurements'
import { makeDecisionFact, factScope } from '../../../support/decision-facts'

function input(): DecisionServiceQualityInput {
  const definition = { ...measurementDefinition, ...factScope }
  const requirement = { ...measurementRequirement, ...factScope }
  const fact = makeDecisionFact({
    kind: 'outcome',
    effectivePeriod: definition.period,
    eventTime: definition.period.start,
    data: {
      definitionKey: 'service-completion/v1',
      populationId: definition.populationId,
      populationCount: '100000',
      completedCount: '99960',
      eligibleCount: '1000',
      missingCount: '0',
      qualityPassedCount: '950',
      sloPassedCount: '970',
      jointPassedCount: '930',
      jointBasis: 'direct_joint',
      sampleMethod: 'synthetic_sample',
      latencyP95Ms: '900',
    },
  })
  return {
    scope: factScope,
    baselineAlternativeRevisionId: 'baseline',
    fixedDefinitionRevisionId: definition.id,
    fixedRequirementRevisionId: requirement.id,
    binding: {
      definitionKey: 'service-completion/v1',
      definitionRevisionId: definition.id,
      requirementRevisionId: requirement.id,
      policyVersion: 'synthetic-service-binding/1',
    },
    definition,
    requirement,
    period: definition.period,
    service: { id: definition.serviceId, revisionId: 'service-revision' },
    inputSnapshotHash: 'a'.repeat(64),
    entries: [
      {
        sourceId: fact.sourceId,
        kinds: ['outcome'],
        syntheticDependency: true,
        state: 'current',
        lineage: { revisions: [], missingParents: [], issues: [] },
        capturedId: 'fixed-fact',
        fact,
        mapping: { id: 'mapping', payloadHash: 'b'.repeat(64) },
        issues: [],
        allocation: {
          ...factScope,
          source: fact,
          sourceCompleteness: 'complete',
          sourceKind: fact.sourceKind,
          sourceEstimated: null,
          mappingRevisionId: 'mapping',
          mappingHash: 'b'.repeat(64),
          syntheticDependency: true,
          status: 'mapped',
          valueKind: 'reference',
          sourceValue: null,
          currency: null,
          recognitionBasis: null,
          unit: null,
          economicEventKey: null,
          unallocatedShare: '0',
          unallocatedValue: null,
          allocations: [
            {
              serviceId: definition.serviceId,
              serviceRevisionId: 'service-revision',
              share: '1',
              value: null,
            },
          ],
        },
      },
    ],
  }
}
describe('고정 자동 원천의 공동 품질', () => {
  it.each(['eligibleCount', 'missingCount'])(
    '원천이 %s를 미확인으로 선언하면 값이 있어도 분모를 확정하지 않습니다',
    (field) => {
      const value = input(),
        entry = value.entries[0]!,
        fact = entry.fact!
      expect(
        deriveDecisionServiceQuality({
          ...value,
          entries: [
            {
              ...entry,
              issues: ['PARTIAL_FACT'],
              fact: { ...fact, completeness: 'partial', missingFields: [`outcome.${field}`] },
            },
          ],
        }).value,
      ).toBeNull()
    },
  )
  it('직접 공동 건수로 표본 비율을 계산하고 전체 성과나 제약 충족으로 승격하지 않습니다', () => {
    const result = deriveDecisionServiceQuality(input())
    expect(result.value).toBe('0.93')
    expect(result.counts?.completed).toBe('99960')
    expect(result.reasonCodes).toContain('SAMPLE_SCOPE_ONLY')
    expect(result.confidence).toBe('assumed')
    expect(result.populationOutcome).toBe('not_derived')
    expect(result.constraintAssessment).toBe('not_derived')
    expect(result.manifest.binding).toEqual(input().binding)
    expect(result.alternativeRevisionId).toBe('baseline')
  })
  it.each(['marginal_only', 'assumed_joint'] as const)(
    '%s를 독립 곱으로 계산하지 않습니다',
    (jointBasis) => {
      const value = input(),
        entry = value.entries[0]!,
        fact = entry.fact!
      if (fact.kind !== 'outcome') throw new Error('fixture')
      const result = deriveDecisionServiceQuality({
        ...value,
        entries: [
          {
            ...entry,
            fact: {
              ...fact,
              data: {
                ...fact.data,
                jointBasis,
                jointPassedCount: jointBasis === 'marginal_only' ? null : '930',
              },
            },
          },
        ],
      })
      expect(result.value).toBeNull()
      expect(result.reasonCodes).toContain('JOINT_NOT_OBSERVED')
    },
  )
  it('고정 정의가 없으면 최신 정의를 선택하지 않습니다', () => {
    expect(
      deriveDecisionServiceQuality({ ...input(), fixedDefinitionRevisionId: null }).value,
    ).toBeNull()
    expect(
      deriveDecisionServiceQuality({ ...input(), definition: null, requirement: null }).value,
    ).toBeNull()
  })
  it('다른 정의 개정과 다른 대안 원천을 복제하지 않습니다', () => {
    expect(
      deriveDecisionServiceQuality({ ...input(), fixedRequirementRevisionId: 'other' }).value,
    ).toBeNull()
    expect(deriveDecisionServiceQuality({ ...input(), entries: [] }).value).toBeNull()
  })
  it('중복 모집단 원천을 합치거나 임의 최신값을 고르지 않습니다', () => {
    const value = input()
    expect(
      deriveDecisionServiceQuality({ ...value, entries: [...value.entries, ...value.entries] })
        .reasonCodes,
    ).toContain('OVERLAPPING_OUTCOME_SOURCES')
  })
  it('같은 고정 입력에 미해결 품질 사슬이 있으면 한 행만으로 확정하지 않습니다', () => {
    const value = input(),
      entry = value.entries[0]!
    expect(
      deriveDecisionServiceQuality({
        ...value,
        entries: [...value.entries, { ...entry, capturedId: null, fact: null, state: 'pending' }],
      }).value,
    ).toBeNull()
  })
  it('0개의 관측을 0%로 만들지 않습니다', () => {
    const value = input(),
      entry = value.entries[0]!,
      fact = entry.fact!
    if (fact.kind !== 'outcome') throw new Error('fixture')
    expect(
      deriveDecisionServiceQuality({
        ...value,
        entries: [
          {
            ...entry,
            fact: {
              ...fact,
              data: {
                ...fact.data,
                eligibleCount: '0',
                missingCount: '0',
                qualityPassedCount: '0',
                sloPassedCount: '0',
                jointPassedCount: '0',
              },
            },
          },
        ],
      }).value,
    ).toBeNull()
  })
  it('관측 분모가 있으면 정확한 공동 통과 0을 보존합니다', () => {
    const value = input(),
      entry = value.entries[0]!,
      fact = entry.fact!
    if (fact.kind !== 'outcome') throw new Error('fixture')
    expect(
      deriveDecisionServiceQuality({
        ...value,
        entries: [
          {
            ...entry,
            fact: {
              ...fact,
              data: {
                ...fact.data,
                qualityPassedCount: '0',
                sloPassedCount: '0',
                jointPassedCount: '0',
              },
            },
          },
        ],
      }).value,
    ).toBe('0')
  })
  it('누락을 빼고 실제 측정 부분만 계산하며 원래 건수를 보존합니다', () => {
    const value = input(),
      entry = value.entries[0]!,
      fact = entry.fact!
    if (fact.kind !== 'outcome') throw new Error('fixture')
    const result = deriveDecisionServiceQuality({
      ...value,
      entries: [
        {
          ...entry,
          issues: ['PARTIAL_FACT'],
          fact: {
            ...fact,
            completeness: 'partial',
            data: {
              ...fact.data,
              missingCount: '50',
              qualityPassedCount: '900',
              sloPassedCount: '920',
              jointPassedCount: '870',
            },
          },
        },
      ],
    })
    expect(result.value).toBe('0.915789473684')
    expect(result.counts?.evaluated).toBe('950')
    expect(result.counts?.missing).toBe('50')
    expect(result.reasonCodes).toContain('PARTIAL_MEASUREMENT')
  })
  it('사용자 가정이나 나눈 모집단을 고객 품질로 바꾸지 않습니다', () => {
    const value = input(),
      entry = value.entries[0]!,
      fact = entry.fact!
    expect(
      deriveDecisionServiceQuality({
        ...value,
        entries: [{ ...entry, fact: { ...fact, sourceKind: 'user_assumption' } }],
      }).value,
    ).toBeNull()
    expect(
      deriveDecisionServiceQuality({
        ...value,
        entries: [{ ...entry, allocation: { ...entry.allocation!, status: 'unsupported_split' } }],
      }).value,
    ).toBeNull()
  })
})
