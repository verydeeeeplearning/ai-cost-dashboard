import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { ServerCustomerReviewInitialPanel } from '@/app/enterprise/server/server-customer-review-initial-panel'
import { EnterpriseCustomerReviewApiClient } from '@/infrastructure/api-client/enterprise-customer-review-api-client'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import type {
  EnterpriseCustomerReview,
  CustomerReviewPublicReference,
} from '@/domain/enterprise/customer-review'
vi.mock('@/app/enterprise/server/server-workspace-session', async (original) => ({
  ...(await original<typeof import('@/app/enterprise/server/server-workspace-session')>()),
  localSyntheticToken: async () => 'synthetic-component-token',
}))
const org = '00000000-0000-4000-8000-000000000201',
  id = '00000000-0000-4000-8000-000000000601'
const reference = {
  kind: 'gpu_price' as const,
  revisionId: 'gpu-prices-2026-10',
  entryId: 'aws-h100-on-demand',
}
function fixed(refs: readonly CustomerReviewPublicReference[]): EnterpriseCustomerReview {
  return {
    id,
    revisionId: '00000000-0000-4000-8000-000000000602',
    organizationId: org,
    dataMode: 'customer',
    schemaVersion: 1,
    revisionNo: 1,
    parentRevisionId: null,
    createdAt: '2026-10-08T00:00:00Z',
    createdBy: id,
    payloadHash: 'a'.repeat(64),
    status: 'connection_deferred',
    customerConnection: 'CUSTOMER-01~03',
    derivedFrom: { fixtureRevisionId: 'DEMO-PF-Q4-r1', relationship: 'audit_only' },
    internalValues: {},
    observations: [],
    publicReferences: refs,
    requirements: [
      {
        key: 'investment',
        question: '투자 자료',
        ownerRole: 'review_owner',
        missingReason: '미입수',
        requiredFields: ['incrementalCash'],
        fixed: null,
        disposition: 'required',
        status: 'missing',
      },
    ],
    syntheticDependency: false,
    resultState: 'not_evaluated',
  }
}
beforeEach(async () => {
  sessionStorage.clear()
  window.history.replaceState({}, '', '/')
  const publicFixed = await new BundledEnterprisePublicEvidenceReader().readFixed(reference)
  expect(publicFixed?.syntheticDependency).toBe(false)
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            scenario: { tca: { organizationId: org } },
            customerPublicReferences: [{ reference, fixed: publicFixed }],
          }),
          { status: 200 },
        ),
    ),
  )
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
describe('초기 고객 입력서 공개 참조의 실제 DOM 조작', () => {
  it('취소는 요청하지 않고 응답유실·재방문 재시도는 같은 refs/body/key, 선택 변경은 새 key를 사용한다', async () => {
    const user = userEvent.setup()
    let saved = fixed([]),
      lost = true
    const create = vi
      .spyOn(EnterpriseCustomerReviewApiClient.prototype, 'create')
      .mockImplementation(async (_scope, body) => {
        saved = fixed(body.publicReferences ?? [])
        if (lost) {
          lost = false
          throw new PlatformApiError(503, { code: 'UPSTREAM_UNAVAILABLE' })
        }
        return saved
      })
    vi.spyOn(EnterpriseCustomerReviewApiClient.prototype, 'read').mockImplementation(
      async () => saved,
    )
    const mounted = render(<ServerCustomerReviewInitialPanel fixtureId="PF-Q4" />)
    const checkbox = await screen.findByRole('checkbox', {
      name: '공개 고정 참조 · aws-h100-on-demand',
    })
    await waitFor(() => expect(checkbox).toBeEnabled())
    await user.click(checkbox)
    await user.click(screen.getByRole('button', { name: '새 서버 초기 입력서 저장 확인' }))
    await user.click(screen.getByRole('button', { name: '서버 초기 입력서 저장 취소' }))
    expect(create).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '새 서버 초기 입력서 저장 확인' }))
    const button = screen.getByRole('button', { name: '서버 초기 입력서 생성' })
    act(() => {
      button.click()
      button.click()
      button.click()
    })
    await screen.findByRole('alert')
    expect(create).toHaveBeenCalledTimes(1)
    mounted.unmount()
    render(<ServerCustomerReviewInitialPanel fixtureId="PF-Q4" />)
    await waitFor(() =>
      expect(
        screen.getByRole('checkbox', { name: '공개 고정 참조 · aws-h100-on-demand' }),
      ).toBeChecked(),
    )
    await user.click(screen.getByRole('button', { name: '새 서버 초기 입력서 저장 확인' }))
    await user.click(screen.getByRole('button', { name: '서버 초기 입력서 생성' }))
    await screen.findByTestId('server-customer-review-initial')
    expect(create.mock.calls[0]?.[1]).toEqual({ fixtureId: 'PF-Q4', publicReferences: [reference] })
    expect(create.mock.calls[1]?.[1]).toEqual(create.mock.calls[0]?.[1])
    expect(create.mock.calls[1]?.[2]).toBe(create.mock.calls[0]?.[2])
    expect(screen.getByRole('list', { name: '저장된 공개 고정 참조' })).toHaveTextContent(
      'manual_reference_only',
    )
    expect(screen.getByTestId('server-customer-review-initial')).toHaveTextContent(
      '내부값 0개 · 관측 0개 · 공개 pointer 1개',
    )
    await user.click(screen.getByRole('checkbox', { name: '공개 고정 참조 · aws-h100-on-demand' }))
    await user.click(screen.getByRole('button', { name: '새 서버 초기 입력서 저장 확인' }))
    await user.click(screen.getByRole('button', { name: '서버 초기 입력서 생성' }))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(3))
    expect(create.mock.calls[2]?.[1]).toEqual({ fixtureId: 'PF-Q4' })
    expect(create.mock.calls[2]?.[2]).not.toBe(create.mock.calls[0]?.[2])
  })
  it('이전 버전의 빈 공개 참조 응답유실 key는 새 body 메타데이터가 없어도 재사용한다', async () => {
    const legacyKey = '00000000-0000-4000-8000-000000000701',
      user = userEvent.setup()
    sessionStorage.setItem('enterprise-server-ref:customerReviewCommand', legacyKey)
    sessionStorage.setItem('enterprise-server-ref:customerReviewCommandFixture', 'PF-Q4')
    sessionStorage.setItem('enterprise-server-ref:customerReviewCommandOrganization', org)
    const create = vi
      .spyOn(EnterpriseCustomerReviewApiClient.prototype, 'create')
      .mockResolvedValue(fixed([]))
    vi.spyOn(EnterpriseCustomerReviewApiClient.prototype, 'read').mockResolvedValue(fixed([]))
    render(<ServerCustomerReviewInitialPanel fixtureId="PF-Q4" />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '새 서버 초기 입력서 저장 확인' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '새 서버 초기 입력서 저장 확인' }))
    await user.click(screen.getByRole('button', { name: '서버 초기 입력서 생성' }))
    await screen.findByTestId('server-customer-review-initial')
    expect(create.mock.calls[0]?.[2]).toBe(legacyKey)
    expect(create.mock.calls[0]?.[1]).toEqual({ fixtureId: 'PF-Q4' })
  })
  it('잘못된 공개 참조 초안은 보존하며 저장을 막고 실제 bundle 출처와 미확인 권리를 표시한다', async () => {
    const create = vi.spyOn(EnterpriseCustomerReviewApiClient.prototype, 'create')
    const user = userEvent.setup()
    render(<ServerCustomerReviewInitialPanel fixtureId="PF-Q4" />)
    const input = await screen.findByRole('textbox', { name: '공개 고정 참조 목록' })
    await waitFor(() => expect(input).toBeEnabled())
    await user.clear(input)
    await user.type(input, 'broken json')
    expect(input).toHaveValue('broken json')
    expect(screen.getByRole('button', { name: '새 서버 초기 입력서 저장 확인' })).toBeDisabled()
    expect(create).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: '공개 고정 참조 출처' })).toHaveAttribute(
      'href',
      expect.stringContaining('awsstatic.com'),
    )
    expect(screen.getByRole('region', { name: '서버 초기 고객 입력서 저장' })).toHaveTextContent(
      '권리 unconfirmed',
    )
    expect(sessionStorage.getItem('enterprise-customer-public:' + org + ':PF-Q4')).toBe(
      'broken json',
    )
  })
})
