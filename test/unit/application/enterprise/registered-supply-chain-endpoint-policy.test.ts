import { describe, expect, it } from 'vitest'
import {
  evaluateRegisteredEndpointPolicy,
  type RegisteredEndpointPolicy,
} from '@/application/enterprise/registered-supply-chain-endpoint-policy'
import type { EnterpriseEvidenceRevision } from '@/domain/enterprise/evidence-source'
import { measurementRequirement } from '../../../support/enterprise-measurements'
import { metadata, uid } from '../../domain/enterprise/decision-fixtures'

const requirement = {
  ...measurementRequirement,
  supplyChain: {
    format: 'workload-supply-chain-requirement' as const,
    version: 1 as const,
    languages: ['ko'],
    capabilities: [],
    minimumContextTokens: 16000,
    policy: {
      processingRegions: ['KR'],
      storageRegions: ['KR'],
      maximumRetentionDays: 7,
      allowsTraining: false,
      requiresTenantIsolation: true,
      allowedLicenses: ['mit'],
    },
  },
}
const policy: RegisteredEndpointPolicy = {
  processingRegions: ['KR'],
  storageRegions: ['KR'],
  maximumRetentionDays: 7,
  allowsTraining: false,
  tenantIsolation: true,
  license: 'mit',
}
const evidence: EnterpriseEvidenceRevision = {
  ...metadata(740, 741),
  context: {
    scope: 'organization',
    organizationId: requirement.organizationId,
    dataMode: requirement.dataMode,
  },
  sourceRevisionId: uid(742),
  captureRevisionId: uid(743),
  rightsRevisionId: uid(744),
  provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  obtainedBy: 'reported',
  method: 'registered-supply-chain-scenario/1',
  population: null,
  measurementBoundary: 'declared_endpoint_policy',
  originalUnit: null,
  completeness: 'complete',
  missingScope: null,
  referenceRevisionId: null,
}
describe('등록 endpoint 조건의 회사 policy 판정', () => {
  it('등록 문서가 없으면 공개 가격·AA나 QA pass만으로 policy pass를 만들지 않습니다', () => {
    expect(evaluateRegisteredEndpointPolicy(requirement, null, evidence)).toMatchObject({
      condition: 'policy',
      state: 'unknown',
      basis: 'unknown',
    })
    expect(
      evaluateRegisteredEndpointPolicy(requirement, policy, {
        ...evidence,
        provenance: { sourceKind: 'official_price', syntheticDependency: false },
      }).state,
    ).toBe('unknown')
  })
  it.each([
    { ...policy, processingRegions: ['US'] },
    { ...policy, storageRegions: ['US'] },
    { ...policy, maximumRetentionDays: 8 },
    { ...policy, allowsTraining: true },
    { ...policy, tenantIsolation: false },
    { ...policy, license: 'not-allowed' },
  ])('명시한 요구 위반은 품질 점수로 덮지 않습니다', (value) => {
    expect(evaluateRegisteredEndpointPolicy(requirement, value, evidence)).toMatchObject({
      condition: 'policy',
      state: 'fail',
      basis: 'synthetic',
    })
  })
  it('같은 고정 회사 요구의 조건과 합성 문서가 확인되면 synthetic policy pass를 반환합니다', () => {
    expect(evaluateRegisteredEndpointPolicy(requirement, policy, evidence)).toMatchObject({
      condition: 'policy',
      state: 'pass',
      basis: 'synthetic',
    })
  })
  it('요구한 license·보존·tenant 조건의 미확인은 unknown으로 남깁니다', () => {
    for (const value of [
      { ...policy, license: null },
      { ...policy, maximumRetentionDays: null },
      { ...policy, tenantIsolation: null },
    ])
      expect(evaluateRegisteredEndpointPolicy(requirement, value, evidence).state).toBe('unknown')
  })
})
