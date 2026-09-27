import { clerk } from '@clerk/testing/playwright'
import { expect, test, type Page } from '@playwright/test'

test.describe.configure({ mode: 'serial' })

test('관리자가 보낸 초대를 같은 이메일의 사용자가 수락하면, 조직에 가입한다', async ({ page }) => {
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  const organizationId = await personalOrganizationId(page)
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

  await page.goto('/')
  await clerk.signOut({ page })
  await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
  await page.goto('/account')
  const received = page.getByRole('table', { name: '받은 초대' })
  await expect(received.getByRole('button', { name: '수락' })).toBeVisible()
  await received.getByRole('button', { name: '수락' }).click()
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
  const organizationId = await personalOrganizationId(page)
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

  await page.goto('/')
  await clerk.signOut({ page })
  await signIn(page, process.env.PLATFORM_TEST_VIEWER_EMAIL!)
  await page.goto('/account')
  await expect(page.getByText('받은 초대가 없다.')).toBeVisible()
  const response = await platformRequest(
    page,
    'POST',
    `/api/invitations/${invitationId}/accept`,
    {},
  )
  expect(response.status).toBe(403)
})

async function signIn(page: Page, emailAddress: string): Promise<void> {
  await page.goto('/')
  await clerk.signIn({ page, emailAddress })
  await page.goto('/account')
  await expect(page.getByRole('heading', { name: '내 계정' })).toBeVisible()
  await expect(page.getByRole('table', { name: '소속 조직' })).toBeVisible()
}

async function personalOrganizationId(page: Page): Promise<string> {
  const response = await platformRequest(page, 'GET', '/api/me')
  expect(response.status).toBe(200)
  const organizations = record(response.body).organizations
  if (!Array.isArray(organizations)) throw new Error('조직 목록을 찾을 수 없다.')
  return stringField(organizations[0], 'id')
}

async function platformRequest(
  page: Page,
  method: 'GET' | 'POST',
  path: string,
  body?: object,
): Promise<{ readonly status: number; readonly body: unknown }> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const clerk = (
        window as unknown as {
          Clerk?: { session?: { getToken: () => Promise<string | null> } }
        }
      ).Clerk
      const token = await clerk?.session?.getToken()
      if (!token) throw new Error('Clerk 세션 토큰을 찾을 수 없다.')
      const response = await fetch(path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined
            ? {}
            : { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: response.status, body: (await response.json()) as unknown }
    },
    { method, path, body },
  )
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('API 응답 본문이 객체가 아니다.')
  }
  return value as Record<string, unknown>
}

function stringField(value: unknown, field: string): string {
  const result = record(value)[field]
  if (typeof result !== 'string') throw new Error(`API 응답의 ${field} 필드를 찾을 수 없다.`)
  return result
}
