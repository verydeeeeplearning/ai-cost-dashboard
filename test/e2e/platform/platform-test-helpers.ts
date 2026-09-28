import { clerk } from '@clerk/testing/playwright'
import { expect, type Page } from '@playwright/test'

export async function signIn(page: Page, emailAddress: string): Promise<void> {
  await page.goto('/')
  await clerk.signIn({ page, emailAddress })
  await page.goto('/account')
  await expect(page.getByRole('heading', { name: '내 계정' })).toBeVisible()
  await expect(page.getByRole('table', { name: '소속 조직' })).toBeVisible()
}

export async function signOut(page: Page): Promise<void> {
  await page.goto('/')
  await clerk.signOut({ page })
}

export async function firstOrganizationId(page: Page): Promise<string> {
  const response = await platformRequest(page, 'GET', '/api/me')
  expect(response.status).toBe(200)
  const organizations = record(response.body).organizations
  if (!Array.isArray(organizations)) throw new Error('조직 목록을 찾을 수 없다.')
  const personal = organizations.find((value: unknown) => {
    const organization = record(value)
    return (
      organization.kind === 'personal' &&
      Array.isArray(organization.roles) &&
      organization.roles.includes('admin')
    )
  })
  return stringField(personal ?? organizations[0], 'id')
}

export async function platformRequest(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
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

export function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('API 응답 본문이 객체가 아니다.')
  }
  return value as Record<string, unknown>
}

export function stringField(value: unknown, field: string): string {
  const result = record(value)[field]
  if (typeof result !== 'string') throw new Error(`API 응답의 ${field} 필드를 찾을 수 없다.`)
  return result
}
