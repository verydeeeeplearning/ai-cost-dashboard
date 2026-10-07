import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseProvenance,
  assertEnterpriseRevision,
  assertEnterpriseRevisionRef,
  deriveEnterpriseSyntheticDependency,
  type EnterpriseRevision,
} from '@/domain/enterprise/revision'

const entityId = '11111111-1111-4111-8111-111111111111'
const id = '22222222-2222-4222-8222-222222222222'
const parentRevisionId = '33333333-3333-4333-8333-333333333333'
const revision: EnterpriseRevision = {
  id,
  entityId,
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: '2026-10-07T00:00:00Z',
  createdBy: '44444444-4444-4444-8444-444444444444',
}
const scope = { organizationId: entityId, dataMode: 'customer' as const }

describe('전사 개정 계약', () => {
  it('영속 ID와 개정 ID가 다른 첫 개정과 후속 개정을 허용한다', () => {
    expect(() => assertEnterpriseRevision(revision)).not.toThrow()
    expect(() =>
      assertEnterpriseRevision({ ...revision, revisionNo: 2, parentRevisionId }),
    ).not.toThrow()
    expect(() => assertEnterpriseRevisionRef({ entityId, revisionId: id })).not.toThrow()
  })

  it.each([
    { id: entityId },
    { id: 'revision-v1' },
    { entityId: 'template-id' },
    { revisionNo: 0 },
    { revisionNo: 1.5 },
    { revisionNo: Number.NaN },
    { revisionNo: Number.MAX_SAFE_INTEGER + 1 },
    { schemaVersion: 0 },
    { schemaVersion: Number.POSITIVE_INFINITY },
    { payloadHash: 'hash' },
    { createdAt: '2026-02-30T00:00:00Z' },
    { createdBy: '' },
    { parentRevisionId: id },
    { parentRevisionId: entityId },
    { parentRevisionId },
    { revisionNo: 2 },
  ])('잘못된 개정 식별·번호·시간·부모를 거부한다: %j', (change) => {
    expect(() => assertEnterpriseRevision({ ...revision, ...change })).toThrow(InvalidInputError)
  })

  it('영속 ID를 개정 ID 대신 쓰는 참조를 거부한다', () => {
    expect(() => assertEnterpriseRevisionRef({ entityId, revisionId: entityId })).toThrow(
      InvalidInputError,
    )
  })

  it('고객 공간의 합성 가정과 비합성 관측을 각각 허용한다', () => {
    expect(() =>
      assertEnterpriseProvenance({ sourceKind: 'user_assumption', syntheticDependency: true }),
    ).not.toThrow()
    expect(() =>
      assertEnterpriseProvenance({ sourceKind: 'telemetry', syntheticDependency: false }),
    ).not.toThrow()
    expect(() =>
      assertEnterpriseProvenance({ sourceKind: 'synthetic_fixture', syntheticDependency: false }),
    ).toThrow(InvalidInputError)
  })

  it('합성 의존을 결과에 전파하고 비합성 의존만 있으면 false를 유지한다', () => {
    expect(
      deriveEnterpriseSyntheticDependency(scope, [
        { ...scope, sourceKind: 'telemetry', syntheticDependency: false },
        { ...scope, sourceKind: 'user_assumption', syntheticDependency: true },
      ]),
    ).toBe(true)
    expect(
      deriveEnterpriseSyntheticDependency(scope, [
        { ...scope, sourceKind: 'telemetry', syntheticDependency: false },
      ]),
    ).toBe(false)
  })

  it('고객 공간에서 demo 내부 의존과 다른 조직의 의존을 거부한다', () => {
    expect(() =>
      deriveEnterpriseSyntheticDependency(scope, [
        { ...scope, dataMode: 'demo', sourceKind: 'synthetic_fixture', syntheticDependency: true },
      ]),
    ).toThrow(InvalidInputError)
    expect(() =>
      deriveEnterpriseSyntheticDependency(scope, [
        { ...scope, organizationId: id, sourceKind: 'telemetry', syntheticDependency: false },
      ]),
    ).toThrow(InvalidInputError)
  })
})
