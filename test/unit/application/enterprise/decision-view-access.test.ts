import { describe, expect, it, vi } from 'vitest'
import {
  ReadDecisionViewAccess,
  type DecisionViewField,
} from '@/application/enterprise/decision-view-access'
import { requireEnterpriseAccess } from '@/application/enterprise/access'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import { decisionScope as scope, uid } from '../../domain/enterprise/decision-fixtures'
import { evidenceRights } from '../../../support/enterprise-evidence'

const actor = (roles: readonly OrganizationRole[]) => ({
  kind: 'user' as const,
  userId: uid(200),
  verifiedEmail: null,
  memberships: [{ organizationId: scope.organizationId, roles }],
  platformRoles: [],
})
const context: RequestContext = {
  actor: actor(['admin']),
  requestId: 'view-access',
  now: new Date('2026-10-10T00:00:00Z'),
}
const field = (value: unknown, changes: Partial<DecisionViewField> = {}): DecisionViewField => ({
  scope,
  value,
  references: [],
  evidenceRefs: [],
  targets: [],
  dependsOn: [],
  ...changes,
})
const fields = {
  cost: field(
    { value: '1234567', unit: 'KRW', sourceRefs: ['secret-contract'] },
    {
      references: [
        {
          kind: 'organization',
          organizationId: scope.organizationId,
          dataKind: 'commercial_contract',
        },
      ],
    },
  ),
  delta: field('-54321', { dependsOn: ['cost'] }),
  rank: field(1, { dependsOn: ['delta'] }),
  tooltip: field('계약 원가1234567원', { dependsOn: ['cost'] }),
  csv: field('private,1234567', { dependsOn: ['cost', 'rank'] }),
  summary: field('가장 저렴한 대안', { dependsOn: ['rank'] }),
  question: field('상담 운영 방식을 검토합니다.'),
}

function fixture(
  options: {
    roles?: readonly OrganizationRole[]
    secondRoles?: readonly OrganizationRole[]
    revokedEvidence?: boolean
    expiresDuringRead?: boolean
    readerError?: Error
  } = {},
) {
  let snapshot = 0
  const requireReadAccess = vi.fn<EnterpriseReadPorts['currentAccess']['requireReadAccess']>(
    async (request) => {
      const current = actor(
        snapshot >= 2
          ? (options.secondRoles ?? options.roles ?? ['admin'])
          : (options.roles ?? ['admin']),
      )
      requireEnterpriseAccess(current, request.organizationId, request.action, request.references)
      return current
    },
  )
  const target = { type: 'business_service' as const, entityId: uid(300), revisionId: uid(301) }
  const readFixedEvidenceBinding = vi.fn(async () => {
    if (options.readerError) throw options.readerError
    return {
      source: { id: uid(302), sourceKind: 'official_price', context: { scope: 'public' } },
      applicability: { target },
    }
  })
  const getSourceControl = vi.fn(async () => ({
    state: options.revokedEvidence && snapshot >= 2 ? 'access_restricted' : 'available',
    currentRightsRevisionId: uid(303),
  }))
  const ports = {
    currentAccess: { requireReadAccess },
    evidence: {
      readFixedEvidenceBinding,
      getSourceControl,
      getRightsRevision: async () => ({
        ...evidenceRights,
        validUntil: options.expiresDuringRead ? '2026-10-10T00:00:01Z' : null,
      }),
    },
  } as unknown as EnterpriseReadPorts
  const readSnapshot: EnterpriseUnitOfWork['readSnapshot'] = async (work) => {
    snapshot++
    return work(ports)
  }
  return {
    service: new ReadDecisionViewAccess(
      { readSnapshot },
      {
        now: () => (snapshot >= 2 ? '2026-10-10T00:00:02Z' : '2026-10-10T00:00:00Z'),
      },
    ),
    requireReadAccess,
    readFixedEvidenceBinding,
    target,
  }
}

describe('화면 파생값의 현재 권한 투영', () => {
  it('조회 후 권한이 회수되면 원값·차액·순위·툴팁·CSV·요약을 함께 제한한다', async () => {
    const f = fixture({ secondRoles: ['viewer'] })
    const before = JSON.stringify(fields)
    const result = await f.service.execute(context, scope, scope, fields)
    for (const key of ['cost', 'delta', 'rank', 'tooltip', 'csv', 'summary']) {
      expect(result[key]).toEqual({
        state: 'restricted',
        value: null,
        reasonCode: 'CURRENT_ACCESS_RESTRICTED',
      })
    }
    expect(result.question).toEqual({ state: 'available', value: fields.question.value })
    expect(JSON.stringify(result)).not.toMatch(/1234567|54321|secret-contract|가장 저렴/)
    expect(JSON.stringify(fields)).toBe(before)
    expect(f.requireReadAccess).toHaveBeenCalled()
  })

  it('현재 권한이 있으면 정밀값을 바꾸지 않고 반환한다', async () => {
    const result = await fixture().service.execute(context, scope, scope, fields)
    expect(result.cost).toEqual({ state: 'available', value: fields.cost.value })
    expect(result.csv).toEqual({ state: 'available', value: fields.csv.value })
  })

  it.each(['demo', 'customer'] as const)(
    '%s 요청은 다른 mode의 저장 값을 노출하지 않는다',
    async (dataMode) => {
      const requested: EnterpriseScope = { ...scope, dataMode }
      const stored: EnterpriseScope = {
        ...scope,
        dataMode: dataMode === 'demo' ? 'customer' : 'demo',
      }
      await expect(fixture().service.execute(context, requested, stored, {})).rejects.toMatchObject(
        { code: 'NOT_FOUND' },
      )
    },
  )

  it('관리자도 다른 조직의 문서·필드·근거를 한 화면에서 읽을 수 없다', async () => {
    const other = { ...scope, organizationId: uid(999) }
    await expect(fixture().service.execute(context, scope, other, {})).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    await expect(
      fixture().service.execute(context, scope, scope, { cost: field('secret', { scope: other }) }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      fixture().service.execute(context, scope, scope, {
        cost: field('secret', {
          references: [
            { kind: 'organization', organizationId: other.organizationId, dataKind: 'billing' },
          ],
        }),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it.each([
    { roles: ['viewer'], write: 'restricted', approve: 'restricted' },
    { roles: ['editor'], write: 'available', approve: 'restricted' },
    { roles: ['budget_approver'], write: 'restricted', approve: 'available' },
    { roles: ['admin'], write: 'available', approve: 'available' },
  ] as const)('현재 역할 $roles의 읽기·쓰기·승인을 분리한다', async ({ roles, write, approve }) => {
    const result = await fixture({ roles }).service.execute(context, scope, scope, {
      read: field(true),
      write: field(true, { action: 'enterprise.write' }),
      approve: field(true, { action: 'portfolio.approve' }),
    })
    expect(result.read?.state).toBe('available')
    expect(result.write?.state).toBe(write)
    expect(result.approve?.state).toBe(approve)
  })

  it('요청에 남은 관리자 역할이 현재 조직 자격을 대신하지 않는다', async () => {
    await expect(
      fixture({ roles: [] }).service.execute(context, scope, scope, fields),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('공개 근거의 현재 사용권도 응답 직전 다시 확인한다', async () => {
    const f = fixture({ revokedEvidence: true })
    const result = await f.service.execute(context, scope, scope, {
      price: field('99', {
        evidenceRefs: [
          {
            scope: 'public',
            dataType: 'official_price',
            revisionId: uid(310),
            applicabilityRevisionId: uid(311),
          },
        ],
        targets: [f.target],
      }),
      difference: field('-10', { dependsOn: ['price'] }),
    })
    expect(result.price?.state).toBe('restricted')
    expect(result.difference?.state).toBe('restricted')
    expect(f.readFixedEvidenceBinding).toHaveBeenCalledTimes(2)
  })

  it('요청 시작 뒤 만료된 이용권은 응답 직전 시각으로 거부한다', async () => {
    const f = fixture({ expiresDuringRead: true })
    const result = await f.service.execute(context, scope, scope, {
      price: field('99', {
        evidenceRefs: [
          {
            scope: 'public',
            dataType: 'official_price',
            revisionId: uid(310),
            applicabilityRevisionId: uid(311),
          },
        ],
        targets: [f.target],
      }),
    })
    expect(result.price?.state).toBe('restricted')
  })

  it.each(['demo', 'customer'] as const)(
    '%s 합성 fixture도 같은 범위와 현재 권한에서는 읽을 수 있다',
    async (dataMode) => {
      const requested: EnterpriseScope = { ...scope, dataMode }
      const result = await fixture({ roles: ['viewer'] }).service.execute(
        context,
        requested,
        requested,
        {
          question: field('합성 조직 fixture', { scope: requested }),
        },
      )
      expect(result.question?.state).toBe('available')
    },
  )

  it('명시적 references에서 빠진 내부 근거도 해당 자료 읽기 권한을 요구한다', async () => {
    const result = await fixture({ roles: ['editor'] }).service.execute(context, scope, scope, {
      invoice: field('999', {
        evidenceRefs: [
          {
            scope: 'organization',
            ...scope,
            dataType: 'organization_invoice',
            revisionId: uid(310),
            applicabilityRevisionId: uid(311),
          },
        ],
      }),
    })
    expect(result.invoice?.state).toBe('restricted')
  })

  it.each<Readonly<Record<string, DecisionViewField>>>([
    { a: field('a', { dependsOn: ['missing'] }) },
    { a: field('a', { dependsOn: ['b'] }), b: field('b', { dependsOn: ['a'] }) },
  ])('누락·순환 의존성을 공개 필드로 취급하지 않는다', async (input) => {
    await expect(fixture().service.execute(context, scope, scope, input)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })

  it('내부 근거의 자료 모드가 다르면 참조를 거부한다', async () => {
    await expect(
      fixture().service.execute(context, scope, scope, {
        cost: field('secret', {
          evidenceRefs: [
            {
              scope: 'organization',
              ...scope,
              dataMode: 'customer',
              dataType: 'organization_invoice',
              revisionId: uid(310),
              applicabilityRevisionId: uid(311),
            },
          ],
        }),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it.each<Readonly<Record<string, DecisionViewField>>>([
    Object.fromEntries(Array.from({ length: 129 }, (_, i) => [`field${i}`, field(i)])),
    { '.invalid': field('hidden') },
  ])('필드 수·식별자 계약을 벗어나면 반환하지 않는다', async (input) => {
    await expect(fixture().service.execute(context, scope, scope, input)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })

  it('저장소 장애를 허용 또는 단순 권한 제한으로 숨기지 않는다', async () => {
    const error = new Error('storage unavailable')
    const f = fixture({ readerError: error })
    await expect(
      f.service.execute(context, scope, scope, {
        price: field('99', {
          evidenceRefs: [
            {
              scope: 'public',
              dataType: 'official_price',
              revisionId: uid(310),
              applicabilityRevisionId: uid(311),
            },
          ],
          targets: [f.target],
        }),
      }),
    ).rejects.toBe(error)
  })
})
