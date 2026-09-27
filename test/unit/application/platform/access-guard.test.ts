import { describe, expect, it } from 'vitest'
import type { Actor } from '@/domain/platform/access/authorize'
import { checkOrganizationAccess } from '@/application/platform/access-guard'
import { FakeOrganizationRepository } from '../../../support/platform-fakes'

const editor: Actor = {
  kind: 'user',
  userId: 'user-1',
  verifiedEmail: 'user@example.com',
  memberships: [{ organizationId: 'org-1', roles: ['editor'] }],
  platformRoles: [],
}

describe('조직 대상 접근 확인', () => {
  const find = async () => ({ id: 'target-1', organizationId: 'org-1' })

  it('익명 행위자는 UNAUTHENTICATED다', async () => {
    const result = await checkOrganizationAccess(
      { kind: 'anonymous' },
      'project.read',
      'project-1',
      async () => ({ id: 'project-1', organizationId: 'org-1' }),
    )
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'UNAUTHENTICATED' },
      reason: 'unauthenticated',
    })
  })

  it('대상이 없거나 다른 조직이면, NOT_FOUND다', async () => {
    const repository = new FakeOrganizationRepository([
      { id: 'project-2', organizationId: 'org-2' },
    ])
    const missing = await checkOrganizationAccess(
      editor,
      'project.read',
      'missing',
      repository.findInOrganizations.bind(repository),
    )
    expect(missing).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' }, reason: 'not_found' })
    const other = await checkOrganizationAccess(
      editor,
      'project.read',
      'project-2',
      repository.findInOrganizations.bind(repository),
    )
    expect(other).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' }, reason: 'not_found' })
  })

  it('조회 포트가 다른 조직의 대상을 반환해도, 접근을 거부한다', async () => {
    const result = await checkOrganizationAccess(editor, 'project.read', 'project-2', async () => ({
      id: 'project-2',
      organizationId: 'org-2',
    }))
    expect(result).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' }, reason: 'not_found' })
  })

  it('같은 조직에서 권한이 부족하면, FORBIDDEN이다', async () => {
    const result = await checkOrganizationAccess(
      editor,
      'membership.change_roles',
      'membership-1',
      async () => ({ id: 'membership-1', organizationId: 'org-1' }),
    )
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
      reason: 'missing_permission',
    })
  })

  it('대상 조직에 속하고 권한이 있으면, 대상을 반환한다', async () => {
    const result = await checkOrganizationAccess(
      editor,
      'project.read',
      'project-1',
      async (_id, organizationIds) =>
        organizationIds.includes('org-1') ? { id: 'project-1', organizationId: 'org-1' } : null,
    )
    expect(result).toEqual({ ok: true, resource: { id: 'project-1', organizationId: 'org-1' } })
  })

  it('모두 필요한 권한과 하나만 필요한 권한을 구분한다', async () => {
    expect(await checkOrganizationAccess(editor, 'scenario.clone', 'target-1', find)).toMatchObject(
      {
        ok: true,
      },
    )
    expect(
      await checkOrganizationAccess(editor, 'public_link.revoke', 'target-1', find),
    ).toMatchObject({
      ok: true,
    })
    const viewer: Actor = {
      ...editor,
      memberships: [{ organizationId: 'org-1', roles: ['viewer'] }],
    }
    for (const action of ['scenario.clone', 'public_link.revoke'] as const) {
      expect(await checkOrganizationAccess(viewer, action, 'target-1', find)).toMatchObject({
        ok: false,
        error: { code: 'FORBIDDEN' },
      })
    }
  })

  it('활성 구성원 자격과 확인된 이메일을 별도로 판단한다', async () => {
    expect(
      await checkOrganizationAccess(editor, 'membership.leave', 'target-1', find),
    ).toMatchObject({
      ok: true,
    })
    expect(
      await checkOrganizationAccess(editor, 'invitation.accept', 'target-1', find),
    ).toMatchObject({
      ok: true,
    })
    expect(
      await checkOrganizationAccess(
        { ...editor, verifiedEmail: null },
        'invitation.accept',
        'target-1',
        find,
      ),
    ).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } })
  })

  it('공개 조회와 토큰 조회를 조직 대상 권한으로 인정하지 않는다', async () => {
    for (const action of ['catalog.read', 'public_link.read'] as const) {
      expect(await checkOrganizationAccess(editor, action, 'target-1', find)).toMatchObject({
        ok: false,
        error: { code: 'FORBIDDEN' },
      })
    }
  })
})
