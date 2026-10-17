import { beforeEach, expect, it, vi } from 'vitest'
import CasePage from '@/app/enterprise/[organizationId]/decision-cases/[caseId]/page'
import EconomicsPage from '@/app/enterprise/[organizationId]/decision-cases/[caseId]/economics/page'
import HomePage from '@/app/enterprise/[organizationId]/page'

const navigation = vi.hoisted(() => ({
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`)
  }),
  notFound: vi.fn((): never => {
    throw new Error('NOT_FOUND')
  }),
}))
vi.mock('next/navigation', () => navigation)
vi.mock('@/app/enterprise/demo-screen-clients', () => ({
  DemoComparisonClient: () => null,
  DemoEconomicsClient: () => null,
  DemoOverviewClient: () => null,
}))
vi.mock('@/app/enterprise-customer-page', () => ({ EnterpriseCustomerPage: () => null }))
const organizationId = '00000000-0000-4000-8000-000000000201'
const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const evaluationRunId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
beforeEach(() => vi.clearAllMocks())

it.each([
  [CasePage, ''],
  [EconomicsPage, '#decision-comparison'],
] as const)(
  '기존 안건·경제성 URL의 합성 고정 평가와 지문을 새 화면에 보존합니다: %#',
  async (Page, suffix) => {
    const query = {
      dataMode: 'demo',
      evaluationRunId,
      fingerprint: 'a'.repeat(64),
      paymentClassificationId: caseId,
    }
    await expect(
      Page({
        params: Promise.resolve({ organizationId, caseId }),
        searchParams: Promise.resolve(query),
      }),
    ).rejects.toThrow('REDIRECT:')
    expect(navigation.redirect).toHaveBeenCalledWith(
      `/enterprise/${organizationId}/decision-cases/${caseId}/workspace?${new URLSearchParams(query)}${suffix}`,
    )
  },
)

it('기존 조직 URL에서 명시한 합성 모드는 결정할 일로 연결합니다', async () => {
  await expect(
    HomePage({
      params: Promise.resolve({ organizationId }),
      searchParams: Promise.resolve({ dataMode: 'demo', status: 'open' }),
    }),
  ).rejects.toThrow('REDIRECT:')
  expect(navigation.redirect).toHaveBeenCalledWith(
    `/enterprise/${organizationId}/decision-home?dataMode=demo&status=open`,
  )
})

it.each([CasePage, EconomicsPage])(
  '고객 조회와 이전 demo 안건 경로는 유지합니다: %#',
  async (Page) => {
    await expect(
      Page({
        params: Promise.resolve({ organizationId, caseId }),
        searchParams: Promise.resolve({ dataMode: 'customer' }),
      }),
    ).resolves.toBeDefined()
    await expect(
      Page({
        params: Promise.resolve({ organizationId: 'demo', caseId: 'assist' }),
        searchParams: Promise.resolve({ dataMode: 'demo' }),
      }),
    ).resolves.toBeDefined()
    expect(navigation.redirect).not.toHaveBeenCalled()
  },
)

it.each([CasePage, EconomicsPage])(
  '합성 저장 경로의 잘못된 식별자는 이동 전에 거부합니다: %#',
  async (Page) => {
    await expect(
      Page({
        params: Promise.resolve({ organizationId, caseId: '../other' }),
        searchParams: Promise.resolve({ dataMode: 'demo' }),
      }),
    ).rejects.toThrow('NOT_FOUND')
    expect(navigation.redirect).not.toHaveBeenCalled()
  },
)
