import { expect, test } from '@playwright/test'
import {
  firstOrganizationId,
  platformRequest,
  signIn,
  signOut,
  stringField,
} from './platform-test-helpers'

test.describe.configure({ mode: 'serial' })

test('키보드로 구성원의 역할을 바꾸면, 감사 기록에 역할 변경이 표시된다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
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
  const accepted = await platformRequest(
    page,
    'POST',
    `/api/invitations/${invitationId}/accept`,
    {},
  )
  expect(accepted.status).toBe(200)

  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  await page.goto('/settings/organization')
  const memberRow = page
    .getByRole('table', { name: '구성원' })
    .getByRole('row')
    .filter({
      has: page.getByRole('cell', { name: process.env.PLATFORM_TEST_EDITOR_EMAIL!, exact: true }),
    })
  const edit = memberRow.getByRole('button', { name: '역할 변경' })
  await edit.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '역할 변경' })
  const editor = dialog.getByRole('checkbox', { name: '편집자' })
  await editor.focus()
  await page.keyboard.press('Space')
  const approver = dialog.getByRole('checkbox', { name: '예산 승인자' })
  await approver.focus()
  await page.keyboard.press('Space')
  const save = dialog.getByRole('button', { name: '저장' })
  await save.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).not.toBeVisible()
  await page.goto('/settings/audit')
  await expect(page.getByRole('table', { name: '감사 기록' })).toContainText('역할 변경')
})

test('유일한 관리자는 자기 관리자 역할을 제거할 수 없다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  await page.goto('/settings/organization')
  const selfRow = page.getByRole('table', { name: '구성원' }).getByRole('row').filter({
    hasText: process.env.PLATFORM_TEST_ADMIN_EMAIL!,
  })
  await selfRow.getByRole('button', { name: '역할 변경' }).click()
  const dialog = page.getByRole('dialog', { name: '역할 변경' })
  await dialog.getByRole('checkbox', { name: '관리자' }).uncheck()
  await expect(dialog.getByText('다른 구성원에게 관리자 역할을 먼저 부여한다.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: '저장' })).toBeDisabled()
})

test('관리자 역할을 잃은 사용자의 다음 구성원 목록 요청은 403이다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  const organizationId = await firstOrganizationId(page)
  const invitation = await platformRequest(
    page,
    'POST',
    `/api/organizations/${organizationId}/invitations`,
    {
      email: process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL,
      roles: ['admin'],
    },
  )
  expect(invitation.status).toBe(201)
  const invitationId = stringField(invitation.body, 'id')

  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const accepted = await platformRequest(
    page,
    'POST',
    `/api/invitations/${invitationId}/accept`,
    {},
  )
  expect(accepted.status).toBe(200)

  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  await page.goto('/settings/organization')
  const otherRow = page.getByRole('table', { name: '구성원' }).getByRole('row').filter({
    hasText: process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!,
  })
  await otherRow.getByRole('button', { name: '역할 변경' }).click()
  const dialog = page.getByRole('dialog', { name: '역할 변경' })
  await dialog.getByRole('checkbox', { name: '조회자' }).check()
  await dialog.getByRole('button', { name: '저장' }).click()
  await expect(dialog).not.toBeVisible()

  await signOut(page)
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const response = await platformRequest(
    page,
    'GET',
    `/api/organizations/${organizationId}/members`,
  )
  expect(response.status).toBe(403)
})
