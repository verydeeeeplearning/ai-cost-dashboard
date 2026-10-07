import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { normalizeRevisionInput } from '@/application/scenario/normalize-scenario-input'
import {
  workloadRegistrationSchema,
  workloadSplitRevisionSchema,
  workloadMappingHash,
} from '@/infrastructure/persistence/enterprise-workload-mapping-schema'
import { fixedWorkloadScenarioInput } from '@/infrastructure/db/repositories/workload-mapping-support'
import { syntheticScenario } from '../../../support/application'
import {
  mappingId,
  mappingSource,
  mappingMeta,
  mappingRevision,
} from '../../../support/workload-mapping-fixtures'
const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
describe('매핑 strict parser와 전체 시나리오 hash 대사', () => {
  const registration = {
    ...mappingSource,
    ...mappingMeta(mappingSource.projectWorkloadId),
    scenarioId: mappingId(30),
    scenarioHeadRevisionId: mappingSource.scenarioRevisionId,
    sourceInputHash: 'a'.repeat(64),
    quantityBasis: 'declared_assumption',
    assumptionReason: '고정 합성 가정',
    syntheticDependency: true,
  }
  it('등록 수량은 가정이며 actor·scope·observed 추가 필드를 거부한다', () => {
    expect(workloadRegistrationSchema.safeParse(registration).success).toBe(true)
    for (const change of [
      { quantityBasis: 'observed' },
      { syntheticDependency: false },
      { dataMode: 'public' },
      { actor: 'forged' },
      { revisionNo: 2 },
    ])
      expect(workloadRegistrationSchema.safeParse({ ...registration, ...change }).success).toBe(
        false,
      )
  })
  it('policy 자체는 kind·reason·null 상위정책과 엄격한 typed shape만 허용한다', () => {
    const policy = {
      ...mappingRevision(),
      kind: 'workload_split_policy',
      reason: '명시 분할',
      splitPolicyRevisionId: null,
    }
    expect(workloadSplitRevisionSchema.safeParse(policy).success).toBe(true)
    for (const extra of [
      { actual: true },
      { splitPolicyRevisionId: mappingId(50) },
      { kind: 'binding' },
      { reason: '' },
    ])
      expect(workloadSplitRevisionSchema.safeParse({ ...policy, ...extra }).success).toBe(false)
    expect(workloadMappingHash({ ...policy, reason: '정정' })).not.toBe(workloadMappingHash(policy))
  })
  it('보존된 format3 raw와 현재 정규화 전체 JSON을 확인하고 변조·가짜hash를 거부한다', () => {
    const input = syntheticScenario({ releaseId: 'release-one' })
    expect(fixedWorkloadScenarioInput(input, hash(input))).toEqual(input)
    expect(fixedWorkloadScenarioInput(input, hash(normalizeRevisionInput(input)))).toEqual(input)
    expect(() =>
      fixedWorkloadScenarioInput({ ...input, releaseId: 'tampered' }, hash(input)),
    ).toThrow()
    expect(() => fixedWorkloadScenarioInput(input, 'f'.repeat(64))).toThrow()
    expect(() => fixedWorkloadScenarioInput({ foo: 'unknown' }, hash(input))).toThrow()
  })
})
