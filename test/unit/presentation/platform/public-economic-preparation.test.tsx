import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { PublicEconomicPreparation } from '@/app/settings/data/public-economic-preparation'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'

const organizationId = '00000000-0000-4000-8000-000000000201'
const receipt = {
  evidenceId: '00000000-0000-4000-8000-000000000202',
  sourceRevisionId: '00000000-0000-4000-8000-000000000203',
  evidenceHash: 'a'.repeat(64),
  syntheticDependency: false,
}

it('환율 계산 근거는 원래 공개 근거와 수집 기록을 함께 확인하고 실제 거래 환율로 표시하지 않습니다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue({
    revisionId: '00000000-0000-4000-8000-000000000204',
    contentHash: 'a'.repeat(64),
    rate: '1341.486703551669',
    asOf: '2026-10-09',
    referenceEvidence: {
      id: receipt.evidenceId,
      payloadHash: receipt.evidenceHash,
      normalizedHash: 'b'.repeat(64),
    },
    ingestionRunId: '00000000-0000-4000-8000-000000000205',
    duplicate: false,
    scope: 'public',
    actualTransactionRateConfirmed: false,
  })
  render(<PublicEconomicPreparation api={api} organizationId={organizationId} canPublish />)
  await userEvent.click(screen.getByRole('button', { name: '환율 계산 근거 준비' }))
  expect(await screen.findByRole('status')).toHaveTextContent('환율 계산 근거를 준비했습니다')
  expect(vi.mocked(api.request).mock.calls[0]![0]).toBe(
    `/api/organizations/${organizationId}/enterprise/public-fx-reference/from-fixed-capture`,
  )
  expect(vi.mocked(api.request).mock.calls[0]![1]?.body).toEqual({ dataMode: 'demo' })
})

it('공개 가격·임금·환율의 첫 등록은 기존 권리와 상태를 덮어쓰지 않은 응답만 인정합니다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue({
    sources: [
      {
        revisionId: 'public-fixed-v1',
        sourceRevisionId: receipt.sourceRevisionId,
        created: true,
      },
    ],
    rightsAndStateOverwritten: false,
  })
  render(<PublicEconomicPreparation api={api} organizationId={organizationId} canPublish />)
  await userEvent.click(screen.getByRole('button', { name: '공개 가격·임금·환율 근거 준비' }))
  expect(await screen.findByRole('status')).toHaveTextContent(
    '공개 가격·임금·환율 근거를 준비했습니다',
  )
  expect(vi.mocked(api.request).mock.calls[0]![0]).toBe(
    `/api/organizations/${organizationId}/enterprise/public-economic-references/prepare`,
  )
})
it('공개 근거 게시 역할이 없으면 준비 버튼과 요청을 만들지 않습니다', () => {
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn()
  render(<PublicEconomicPreparation api={api} organizationId={organizationId} canPublish={false} />)
  expect(screen.queryByRole('button')).toBeNull()
  expect(api.request).not.toHaveBeenCalled()
})
it('공개 GPU 원문은 고정 자료만 준비하고 기존 권리를 덮어쓴 응답은 성공으로 표시하지 않습니다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi
    .fn()
    .mockResolvedValueOnce(receipt)
    .mockResolvedValueOnce({
      sources: [
        { sourceRevisionId: receipt.sourceRevisionId, revisionId: 'fixed', created: false },
      ],
      rightsAndStateOverwritten: true,
    })
  render(<PublicEconomicPreparation api={api} organizationId={organizationId} canPublish />)
  await userEvent.click(screen.getByRole('button', { name: '클라우드 GPU 가격 근거 준비' }))
  expect(await screen.findByRole('status')).toHaveTextContent(
    '클라우드 GPU 가격 근거를 준비했습니다',
  )
  expect(vi.mocked(api.request).mock.calls[0]![0]).toBe(
    `/api/organizations/${organizationId}/enterprise/public-gpu-reference/from-capture`,
  )
  await userEvent.click(screen.getByRole('button', { name: '공개 가격·임금·환율 근거 준비' }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByRole('status')).toBeNull()
})
it('고정 원문 준비를 같은 멱등 키로 재시도하고 권한이 회수되면 이전 성공 안내를 지웁니다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi
    .fn()
    .mockRejectedValueOnce(
      new PlatformApiError(503, { code: 'TEMPORARY_FAILURE', retryable: true }),
    )
    .mockResolvedValueOnce(receipt)
    .mockRejectedValueOnce(
      new PlatformApiError(403, { code: 'FORBIDDEN', message: '게시 권한 회수' }),
    )
  render(<PublicEconomicPreparation api={api} organizationId={organizationId} canPublish />)
  const power = screen.getByRole('button', { name: '국내 전기요금 근거 준비' })
  await userEvent.click(power)
  await screen.findByRole('alert')
  await userEvent.click(power)
  expect(await screen.findByRole('status')).toHaveTextContent('국내 전기요금 근거를 준비했습니다')
  const [first, second] = vi.mocked(api.request).mock.calls
  expect(first![1]?.idempotencyKey).toBe(second![1]?.idempotencyKey)
  expect(second![0]).toBe(
    `/api/organizations/${organizationId}/enterprise/public-electricity-reference/from-capture`,
  )
  expect(second![1]?.body).toEqual({ dataMode: 'demo' })
  await userEvent.click(screen.getByRole('button', { name: '한국은행 기준금리 근거 준비' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('게시 권한 회수')
  expect(screen.queryByText(/국내 전기요금 근거를 준비했습니다/)).toBeNull()
})
it('관리 범위를 떠나면 진행 중인 준비 요청을 취소합니다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null })
  let finish!: (value: unknown) => void
  api.request = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  ) as typeof api.request
  const ui = render(
    <PublicEconomicPreparation api={api} organizationId={organizationId} canPublish />,
  )
  await userEvent.click(screen.getByRole('button', { name: '한국은행 기준금리 근거 준비' }))
  await waitFor(() => expect(api.request).toHaveBeenCalledOnce())
  ui.unmount()
  expect(vi.mocked(api.request).mock.calls[0]![1]?.signal?.aborted).toBe(true)
  finish(receipt)
  await Promise.resolve()
})
