import { expect, test } from '@playwright/test'
import {
  firstOrganizationId,
  platformRequest,
  record,
  signIn,
  signOut,
  stringField,
} from './platform-test-helpers'

test.describe.configure({ mode: 'serial' })

test('관리자가 보낸 초대를 같은 이메일의 사용자가 수락하면, 조직에 가입한다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  const organizationId = await firstOrganizationId(page)
  const invitation = await platformRequest(
    page,
    'POST',
    `/api/organizations/${organizationId}/invitations`,
    {
      email: process.env.PLATFORM_TEST_EDITOR_EMAIL,
      roles: ['editor'],
    },
  )
  expect(invitation.status).toBe(201)
  const invitationId = stringField(invitation.body, 'id')

  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  await page.goto('/account')
  const received = page.getByRole('table', { name: '받은 초대' })
  const invitationRow = received.locator(`tr[data-invitation-id="${invitationId}"]`)
  await expect(invitationRow.getByRole('button', { name: '수락' })).toBeVisible()
  await invitationRow.getByRole('button', { name: '수락' }).click()
  await expect(page.getByRole('dialog', { name: '현재 조직 선택' })).toBeVisible()
  const me = await platformRequest(page, 'GET', '/api/me')
  expect(me.status).toBe(200)
  expect(record(me.body).organizations).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: organizationId })]),
  )
  const invitations = await platformRequest(page, 'GET', '/api/me/invitations')
  expect(record(invitations.body).items).not.toEqual(
    expect.arrayContaining([expect.objectContaining({ id: invitationId })]),
  )
})

test('다른 이메일로 로그인한 사용자에게 초대가 보이지 않고, 초대 ID 수락은 403이다', async ({
  page,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  const organizationId = await firstOrganizationId(page)
  const invitation = await platformRequest(
    page,
    'POST',
    `/api/organizations/${organizationId}/invitations`,
    {
      email: process.env.PLATFORM_TEST_APPROVER_EMAIL,
      roles: ['budget_approver'],
    },
  )
  expect(invitation.status).toBe(201)
  const invitationId = stringField(invitation.body, 'id')

  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_VIEWER_EMAIL!)
  await page.goto('/account')
  await expect(page.getByRole('table', { name: '소속 조직' })).toBeVisible()
  await expect(page.locator(`tr[data-invitation-id="${invitationId}"]`)).toHaveCount(0)
  const response = await platformRequest(
    page,
    'POST',
    `/api/invitations/${invitationId}/accept`,
    {},
  )
  expect(response.status).toBe(403)
})
