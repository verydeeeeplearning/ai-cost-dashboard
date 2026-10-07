import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import type { EnterpriseEvidenceRef, EnterpriseScope } from '@/domain/enterprise/context'
import { resolveEnterpriseLineage, type EnterpriseLineageNode } from '@/domain/enterprise/lineage'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'

const now = '2026-10-07T00:00:00Z'
const org = '11111111-1111-4111-8111-111111111111'
const scope: EnterpriseScope = { organizationId: org, dataMode: 'customer' }
const publicRef: EnterpriseEvidenceRef = {
  scope: 'public',
  dataType: 'public_benchmark',
  revisionId: 'benchmark-v1',
  applicabilityRevisionId: 'applicability-v1',
}
const internalRef: EnterpriseEvidenceRef = {
  scope: 'organization',
  ...scope,
  dataType: 'user_assumption',
  revisionId: '22222222-2222-4222-8222-222222222222',
  applicabilityRevisionId: '33333333-3333-4333-8333-333333333333',
}
const hash = 'a'.repeat(64)
const appHash = 'b'.repeat(64)
const rights: EnterpriseSourceRightsRevision = {
  id: '44444444-4444-4444-8444-444444444444',
  entityId: '55555555-5555-4555-8555-555555555555',
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'c'.repeat(64),
  createdAt: now,
  createdBy: '66666666-6666-4666-8666-666666666666',
  sourceKind: 'public_benchmark',
  sourceRevisionId: 'benchmark-v1',
  checkedAt: now,
  evidenceLocation: 'https://example.org/terms',
  permissions: {
    read: 'allowed',
    store: 'allowed',
    process: 'allowed',
    internal_report: 'allowed',
    external_report: 'allowed',
    redistribute: 'denied',
  },
  validFrom: null,
  validUntil: null,
  attribution: null,
  restrictions: [],
}
function source(ref: EnterpriseEvidenceRef = publicRef): EnterpriseLineageNode {
  return {
    ref,
    stage: 'evidence',
    payloadHash: hash,
    applicabilityHash: appHash,
    provenance: { sourceKind: ref.dataType, syntheticDependency: false },
    rights: [{ ...rights, sourceKind: ref.dataType, sourceRevisionId: ref.revisionId }],
    dependencies: [],
  }
}
function report(dependencies: EnterpriseLineageNode['dependencies']): EnterpriseLineageNode {
  return { ...source(internalRef), stage: 'report', dependencies, rights: [] }
}
const input = (ref: EnterpriseEvidenceRef = publicRef) => ({
  ref,
  payloadHash: hash,
  applicabilityHash: appHash,
  relationship: 'input' as const,
})

describe('필드별 고정 근거 계보', () => {
  it('다른 고정 출처 개정의 이용 허락을 현재 원천에 적용할 수 없다', () => {
    const wrong = { ...source(), rights: [{ ...rights, sourceRevisionId: 'benchmark-v2' }] }
    expect(() => resolveEnterpriseLineage(scope, publicRef, [wrong], now)).toThrow(
      InvalidInputError,
    )
  })

  it('원천의 이용 조건을 누락하거나 공개 출력에 조직 내부 입력을 연결하면 거부한다', () => {
    expect(() =>
      resolveEnterpriseLineage(scope, publicRef, [{ ...source(), rights: [] }], now),
    ).toThrow(InvalidInputError)
    const publicRoot = { ...source(), dependencies: [input(internalRef)] }
    expect(() =>
      resolveEnterpriseLineage(scope, publicRef, [publicRoot, source(internalRef)], now),
    ).toThrow(InvalidInputError)
  })

  it('공개 근거를 사용한 조직 보고는 조직 범위를 유지하며 권리 교집합을 전파한다', () => {
    const result = resolveEnterpriseLineage(scope, internalRef, [source(), report([input()])], now)
    expect(result.scope).toEqual(internalRef)
    expect(result.syntheticDependency).toBe(false)
    expect(result.permissions.redistribute).toBe('denied')
    expect(result.permissions.read).toBe('allowed')
    expect(result.inputs).toHaveLength(2)
  })

  it('같은 원천을 여러 번 참조해도 입력 개정을 한 번만 반환하며 금액을 생성하지 않는다', () => {
    const result = resolveEnterpriseLineage(
      scope,
      internalRef,
      [source(), report([input(), input()])],
      now,
    )
    expect(result.inputs).toHaveLength(2)
    expect(result).not.toHaveProperty('amount')
  })

  it.each([{ payloadHash: 'd'.repeat(64) }, { applicabilityHash: 'd'.repeat(64) }])(
    '고정 개정의 정확한 원문·적용 hash 불일치를 거부한다: %j',
    (change) => {
      expect(() =>
        resolveEnterpriseLineage(
          scope,
          internalRef,
          [source(), report([{ ...input(), ...change }])],
          now,
        ),
      ).toThrow(InvalidInputError)
    },
  )

  it('이름이나 최신 포인터로 누락된 고정 개정을 대신 연결하지 않는다', () => {
    expect(() => resolveEnterpriseLineage(scope, internalRef, [report([input()])], now)).toThrow(
      InvalidInputError,
    )
    expect(() =>
      resolveEnterpriseLineage(
        scope,
        internalRef,
        [source({ ...publicRef, revisionId: 'latest' }), report([input()])],
        now,
      ),
    ).toThrow(InvalidInputError)
  })

  it('타 조직 노드와 demo 내부 개정의 customer 계산 참조를 거부한다', () => {
    const demo: EnterpriseEvidenceRef = {
      ...internalRef,
      scope: 'organization',
      ...scope,
      dataMode: 'demo',
    }
    expect(() =>
      resolveEnterpriseLineage(scope, internalRef, [source(demo), report([input(demo)])], now),
    ).toThrow(InvalidInputError)
    const other: EnterpriseEvidenceRef = {
      ...internalRef,
      scope: 'organization',
      ...scope,
      organizationId: '77777777-7777-4777-8777-777777777777',
    }
    expect(() =>
      resolveEnterpriseLineage(scope, internalRef, [source(other), report([input(other)])], now),
    ).toThrow(InvalidInputError)
  })

  it('demo의 derived_from은 감사 관계만 반환하고 계산 입력·합성 의존을 이관하지 않는다', () => {
    const demo: EnterpriseEvidenceRef = {
      ...internalRef,
      scope: 'organization',
      ...scope,
      dataMode: 'demo',
    }
    const demoNode = {
      ...source(demo),
      provenance: { sourceKind: 'user_assumption' as const, syntheticDependency: true },
    }
    const root = {
      ...report([{ ...input(demo), relationship: 'derived_from' as const }]),
      rights: [
        {
          ...rights,
          sourceKind: 'user_assumption' as const,
          sourceRevisionId: internalRef.revisionId,
        },
      ],
    }
    const result = resolveEnterpriseLineage(scope, internalRef, [demoNode, root], now)
    expect(result.inputs).toHaveLength(1)
    expect(result.auditRelations).toHaveLength(1)
    expect(result.syntheticDependency).toBe(false)
  })

  it('계보 중간의 합성 의존 제거는 거부하고 최종 보고까지 true를 유지한다', () => {
    const synthetic = {
      ...source(),
      provenance: { sourceKind: 'public_benchmark' as const, syntheticDependency: true },
    }
    expect(() =>
      resolveEnterpriseLineage(scope, internalRef, [synthetic, report([input()])], now),
    ).toThrow(InvalidInputError)
    const root = {
      ...report([input()]),
      provenance: { sourceKind: 'user_assumption' as const, syntheticDependency: true },
    }
    expect(
      resolveEnterpriseLineage(scope, internalRef, [synthetic, root], now).syntheticDependency,
    ).toBe(true)
  })

  it('내부 원천 자료를 공개로 재분류하지 않는다', () => {
    const invoice: EnterpriseEvidenceRef = { ...publicRef, dataType: 'organization_invoice' }
    expect(() => resolveEnterpriseLineage(scope, invoice, [source(invoice)], now)).toThrow(
      InvalidInputError,
    )
  })

  it('계산 계보의 순환과 같은 참조의 충돌하는 개정을 거부한다', () => {
    expect(() =>
      resolveEnterpriseLineage(scope, internalRef, [report([input(internalRef)])], now),
    ).toThrow(InvalidInputError)
    expect(() =>
      resolveEnterpriseLineage(
        scope,
        publicRef,
        [source(), { ...source(), payloadHash: 'd'.repeat(64) }],
        now,
      ),
    ).toThrow(InvalidInputError)
  })

  it('원문 정규화와 대상 적용은 다른 개정·hash를 유지하며 미확인 권리를 허용으로 바꾸지 않는다', () => {
    const unknown = {
      ...source(),
      rights: [
        { ...rights, permissions: { ...rights.permissions, process: 'unconfirmed' as const } },
      ],
    }
    const result = resolveEnterpriseLineage(scope, internalRef, [unknown, report([input()])], now)
    expect(result.inputs[0]?.applicabilityHash).toBe(appHash)
    expect(result.permissions.process).toBe('unconfirmed')
  })

  it('같은 권리 개정 ID와 hash로 이용 조건을 바꾸어 전파할 수 없다', () => {
    const root = {
      ...report([input()]),
      rights: [
        { ...rights, permissions: { ...rights.permissions, redistribute: 'allowed' as const } },
      ],
    }
    expect(() => resolveEnterpriseLineage(scope, internalRef, [source(), root], now)).toThrow(
      InvalidInputError,
    )
  })

  it('서로 다른 권리 개정의 허용은 다른 원천의 금지를 덮어쓰지 않는다', () => {
    const root = {
      ...report([input()]),
      rights: [
        {
          ...rights,
          id: '77777777-7777-4777-8777-777777777777',
          sourceKind: 'user_assumption' as const,
          permissions: { ...rights.permissions, redistribute: 'allowed' as const },
        },
      ],
    }
    const result = resolveEnterpriseLineage(scope, internalRef, [source(), root], now)
    expect(result.permissions.redistribute).toBe('denied')
    expect(result.rightsRevisions).toHaveLength(2)
  })

  it('최종 계보의 권리 상태와 제한 목록은 원천 객체를 후속 변경해도 바뀌지 않는다', () => {
    const mutableRights = {
      ...rights,
      permissions: { ...rights.permissions },
      restrictions: ['출처 표기'],
    }
    const result = resolveEnterpriseLineage(
      scope,
      publicRef,
      [{ ...source(), rights: [mutableRights] }],
      now,
    )
    mutableRights.permissions.redistribute = 'allowed'
    mutableRights.restrictions.push('추가 메모')
    expect(result.rightsRevisions[0]?.permissions.redistribute).toBe('denied')
    expect(result.rightsRevisions[0]?.restrictions).toEqual(['출처 표기'])
  })
})
