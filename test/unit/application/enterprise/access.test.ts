import { describe, expect, it } from 'vitest'
import {
  projectEnterpriseFields,
  requireEnterpriseAccess,
  type EnterpriseDataReference,
} from '@/application/enterprise/access'
import { PlatformError } from '@/application/platform/platform-errors'
import type { Actor } from '@/domain/platform/access/authorize'
import type { OrganizationRole, PlatformRole } from '@/domain/platform/access/roles'

function actor(
  roles: readonly OrganizationRole[],
  platformRoles: readonly PlatformRole[] = [],
): Actor {
  return {
    kind: 'user',
    userId: 'user-1',
    verifiedEmail: null,
    memberships: [{ organizationId: 'org-1', roles }],
    platformRoles,
  }
}

const reference = (
  dataKind: 'billing' | 'measurement' | 'value' | 'commercial_contract',
  organizationId = 'org-1',
): EnterpriseDataReference => ({
  kind: 'organization',
  organizationId,
  dataKind,
})
function errorCode(work: () => unknown): string | null {
  try {
    work()
    return null
  } catch (error) {
    if (!(error instanceof PlatformError)) throw error
    return error.code
  }
}

describe('전사 자료 접근', () => {
  it('viewer는 같은 조직의 공개 참조와 비민감 요약을 조회할 수 있다', () => {
    expect(() =>
      requireEnterpriseAccess(actor(['viewer']), 'org-1', 'enterprise.read', [{ kind: 'public' }]),
    ).not.toThrow()
  })

  it.each(['billing', 'measurement', 'value', 'commercial_contract'] as const)(
    'editor의 초안 쓰기 권한은 %s 자료 읽기 권한을 자동 부여하지 않는다',
    (kind) => {
      expect(
        errorCode(() =>
          requireEnterpriseAccess(actor(['editor']), 'org-1', 'enterprise.write', [
            reference(kind),
          ]),
        ),
      ).toBe('FORBIDDEN')
    },
  )

  it('가격 contract.read만 허용된 viewer는 상업 계약을 조회할 수 없다', () => {
    expect(
      errorCode(() =>
        requireEnterpriseAccess(actor(['viewer']), 'org-1', 'contract.read', [
          reference('commercial_contract'),
        ]),
      ),
    ).toBe('FORBIDDEN')
  })

  it('승인자는 모든 내부 자료 읽기 교집합을 충족하지만 업무 편집 권한은 없다', () => {
    const references = ['billing', 'measurement', 'value', 'commercial_contract'].map((kind) =>
      reference(kind as Parameters<typeof reference>[0]),
    )
    expect(() =>
      requireEnterpriseAccess(actor(['budget_approver']), 'org-1', 'portfolio.approve', references),
    ).not.toThrow()
    expect(
      errorCode(() =>
        requireEnterpriseAccess(actor(['budget_approver']), 'org-1', 'enterprise.write'),
      ),
    ).toBe('FORBIDDEN')
  })

  it('자원 관리에 청구 원천을 참조하면 청구 읽기도 확인한다', () => {
    expect(() =>
      requireEnterpriseAccess(actor(['admin']), 'org-1', 'resource.manage', [reference('billing')]),
    ).not.toThrow()
  })

  it('타 조직 참조는 관리자의 읽기 권한으로도 허용하지 않는다', () => {
    expect(
      errorCode(() =>
        requireEnterpriseAccess(actor(['admin']), 'org-1', 'enterprise.read', [
          reference('billing', 'org-2'),
        ]),
      ),
    ).toBe('NOT_FOUND')
    expect(
      errorCode(() => requireEnterpriseAccess(actor(['admin']), 'org-2', 'enterprise.read')),
    ).toBe('NOT_FOUND')
  })

  it('양쪽 조직의 관리자여도 한 조직 평가에 다른 조직의 내부 자료를 참조할 수 없다', () => {
    const both: Actor = {
      kind: 'user',
      userId: 'user-1',
      verifiedEmail: null,
      memberships: [
        { organizationId: 'org-1', roles: ['admin'] },
        { organizationId: 'org-2', roles: ['admin'] },
      ],
      platformRoles: [],
    }
    expect(
      errorCode(() =>
        requireEnterpriseAccess(both, 'org-1', 'enterprise.read', [reference('billing', 'org-2')]),
      ),
    ).toBe('NOT_FOUND')
  })

  it('호출자가 다시 조회한 자격으로 역할이 변경되면 이전 관리자 권한을 적용하지 않는다', () => {
    expect(() =>
      requireEnterpriseAccess(actor(['admin']), 'org-1', 'portfolio.approve'),
    ).not.toThrow()
    expect(
      errorCode(() => requireEnterpriseAccess(actor(['viewer']), 'org-1', 'portfolio.approve')),
    ).toBe('FORBIDDEN')
  })

  it.each(['platform_admin', 'price_publisher'] as const)(
    '플랫폼 역할 %s는 조직 내부 권한을 부여하지 않는다',
    (role) => {
      expect(
        errorCode(() => requireEnterpriseAccess(actor([], [role]), 'org-1', 'enterprise.read')),
      ).toBe('FORBIDDEN')
    },
  )

  it('익명과 회수된 현재 자격은 각각 인증 오류와 비노출 오류로 거부한다', () => {
    expect(
      errorCode(() => requireEnterpriseAccess({ kind: 'anonymous' }, 'org-1', 'enterprise.read')),
    ).toBe('UNAUTHENTICATED')
    const removed: Actor = {
      kind: 'user',
      userId: 'user-1',
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    }
    expect(errorCode(() => requireEnterpriseAccess(removed, 'org-1', 'enterprise.read'))).toBe(
      'NOT_FOUND',
    )
  })

  it('공개 동작을 조직 자료 접근의 권한 검사로 사용하지 않는다', () => {
    expect(
      errorCode(() =>
        requireEnterpriseAccess(actor(['admin']), 'org-1', 'catalog.read', [reference('billing')]),
      ),
    ).toBe('FORBIDDEN')
  })

  it('공개 수익은 남기고 비공개 비용에서 계산한 금액·차액·비율·순위·원문은 서버 출력에서 제외한다', () => {
    const data = {
      status: 'available',
      revenue: '18000000',
      cost: '10000000',
      difference: '8000000',
      ratio: '0.8',
      rank: 1,
      evidence: 'private',
      unlisted: 'secret',
    }
    const billing = [reference('billing')]
    const fields = [
      { key: 'status', references: [] },
      { key: 'revenue', references: [{ kind: 'public' }] },
      { key: 'cost', references: billing },
      { key: 'difference', references: billing },
      { key: 'ratio', references: billing },
      { key: 'rank', references: billing },
      { key: 'evidence', references: billing },
    ] as const
    expect(projectEnterpriseFields(actor(['viewer']), 'org-1', data, fields)).toEqual({
      status: 'available',
      revenue: '18000000',
    })
    expect(projectEnterpriseFields(actor(['budget_approver']), 'org-1', data, fields)).toEqual({
      status: 'available',
      revenue: '18000000',
      cost: '10000000',
      difference: '8000000',
      ratio: '0.8',
      rank: 1,
      evidence: 'private',
    })
    expect(data.unlisted).toBe('secret')
  })

  it('여러 자료에서 계산한 항목은 모든 자료의 읽기 권한을 확인한다', () => {
    const data = { difference: '8000000' }
    const fields = [
      { key: 'difference', references: [reference('billing'), reference('measurement')] },
    ] as const
    expect(projectEnterpriseFields(actor(['editor']), 'org-1', data, fields)).toEqual({})
    expect(projectEnterpriseFields(actor(['budget_approver']), 'org-1', data, fields)).toEqual(data)
  })
})
