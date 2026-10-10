import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  parseDecisionServiceQualityBinding,
  parseDecisionServiceQualityBindingState,
  normalizeDecisionServiceQualityBindingRegistration,
} from '@/infrastructure/persistence/decision-service-quality-binding-schema'
import {
  measurementDefinition,
  measurementRequirement,
} from '../../../support/enterprise-measurements'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
function hashed<T extends object>(body: T) {
  return { ...body, payloadHash: createHash('sha256').update(canonicalJson(body)).digest('hex') }
}
function binding() {
  return hashed({
    format: 'ai-cost-dashboard/service-quality-binding',
    version: 1,
    organizationId: ORG_ID,
    dataMode: 'demo',
    id: id(8101),
    createdAt: '2026-10-11T01:00:00.000Z',
    createdBy: USER_ID,
    serviceId: measurementDefinition.serviceId,
    serviceRevisionId: id(8102),
    definitionKey: 'service-completion/v1',
    definitionRevisionId: measurementDefinition.id,
    definitionHash: measurementDefinition.payloadHash,
    requirementRevisionId: measurementRequirement.id,
    requirementHash: measurementRequirement.payloadHash,
    policyVersion: 'decision-service-quality-binding/1',
    unit: 'item',
    populationId: measurementDefinition.populationId,
    period: measurementDefinition.period,
    reason: '합성 고정 정의의 명시적 연결입니다.',
  })
}
describe('고정 품질 정책의 엄격한 저장 형식', () => {
  it('고정 pair와 원천 key를 보존하며 숫자 품질값을 입력으로 받지 않습니다', () => {
    expect(parseDecisionServiceQualityBinding(binding()).definitionKey).toBe(
      'service-completion/v1',
    )
    expect(() =>
      normalizeDecisionServiceQualityBindingRegistration({
        serviceRevisionId: id(8102),
        definitionKey: 'service-completion/v1',
        definitionRevisionId: measurementDefinition.id,
        requirementRevisionId: measurementRequirement.id,
        reason: '합성 연결',
        qualityRatio: '0.93',
      }),
    ).toThrow()
  })
  it('정책 본문 변조와 예상하지 않은 필드를 거부합니다', () => {
    expect(() => parseDecisionServiceQualityBinding({ ...binding(), unit: 'request' })).toThrow()
    expect(() => parseDecisionServiceQualityBinding({ ...binding(), latest: true })).toThrow()
  })
  it('철회는 별도 state 개정이고 초기 active와 parent 규칙을 지킵니다', () => {
    const active = hashed({
      format: 'ai-cost-dashboard/service-quality-binding-state',
      version: 1,
      organizationId: ORG_ID,
      dataMode: 'demo',
      id: id(8103),
      bindingRevisionId: id(8101),
      revisionNo: 1,
      parentRevisionId: null,
      state: 'active',
      reason: '정책 등록',
      createdAt: '2026-10-11T01:00:00.000Z',
      createdBy: USER_ID,
    })
    expect(parseDecisionServiceQualityBindingState(active).state).toBe('active')
    const { payloadHash: omitted, ...activeBody } = active
    void omitted
    expect(() =>
      parseDecisionServiceQualityBindingState(
        hashed({ ...activeBody, revisionNo: 2, state: 'active', parentRevisionId: id(8103) }),
      ),
    ).toThrow('등록과 철회')
  })
})
