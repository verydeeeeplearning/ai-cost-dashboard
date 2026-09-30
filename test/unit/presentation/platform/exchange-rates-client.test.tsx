import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FxRevisionDto, OrganizationFxDto } from '@/application/platform/dtos/exchange-rates'
import { OrganizationExchangeRatesClient } from '@/app/exchange-rates-client'

const ORG_ID = '00000000-0000-4000-8000-000000000201'
const ECB: FxRevisionDto = {
  revisionId: '00000000-0000-4000-8000-00000000f001',
  from: 'USD',
  to: 'KRW',
  rate: '1355.4',
  asOf: '2026-09-30',
  provider: 'ECB',
  scope: 'public',
  createdAt: '2026-10-01T00:05:00.000Z',
  stale: false,
}
const ORGANIZATION: OrganizationFxDto = {
  policy: { revisionId: null, generation: 0 },
  defaultRevision: null,
  items: [],
}

function api(publicFails = false) {
  const request = vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
    if (path === '/api/exchange-rates?from=USD&to=KRW&limit=10') {
      if (publicFails) throw new Error('network')
      return { from: 'USD', to: 'KRW', status: 'available', items: [ECB] }
    }
    if (path === `/api/organizations/${ORG_ID}/exchange-rates` && options?.method === undefined)
      return ORGANIZATION
    return {}
  })
  return { request }
}

describe('조직 환율 탭 연결(2C 6-4)', () => {
  it('공개 ECB 개정(L1)과 조직 환율(L2)을 읽고, 기본 환율 변경은 L4에 예상 정책과 함께 요청한 뒤 다시 읽는다', async () => {
    // Arrange
    const user = userEvent.setup()
    const client = api()
    render(<OrganizationExchangeRatesClient api={client as never} organizationId={ORG_ID} />)
    const select = await screen.findByRole('combobox', { name: '기본 환율' })

    // Act
    await user.selectOptions(select, ECB.revisionId)
    await user.click(screen.getByRole('button', { name: '기본 환율 변경' }))

    // Assert
    await waitFor(() =>
      expect(client.request).toHaveBeenCalledWith(
        `/api/organizations/${ORG_ID}/exchange-rate-policy`,
        { method: 'PATCH', body: { expectedRevisionId: null, revisionId: ECB.revisionId } },
      ),
    )
    await waitFor(() =>
      expect(
        client.request.mock.calls.filter(
          ([path]) => path === `/api/organizations/${ORG_ID}/exchange-rates`,
        ),
      ).toHaveLength(2),
    )
  })

  it('수동 기준 추가는 L3에 USD→KRW 방향으로 요청하고, 공개 환율 조회 실패는 조직 자료만으로 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const client = api(true)
    render(<OrganizationExchangeRatesClient api={client as never} organizationId={ORG_ID} />)
    await screen.findByText('공개 ECB 환율을 불러오지 못했다. 조직 수동 기준만 선택할 수 있다.')

    // Act
    await user.type(screen.getByLabelText('1 USD당 KRW'), '1400')
    await user.type(screen.getByLabelText('기준일'), '2026-09-30')
    await user.type(screen.getByLabelText('사유'), '재무팀 기준')
    await user.click(screen.getByRole('button', { name: '수동 기준 추가' }))

    // Assert
    await waitFor(() =>
      expect(client.request).toHaveBeenCalledWith(`/api/organizations/${ORG_ID}/exchange-rates`, {
        method: 'POST',
        body: { from: 'USD', to: 'KRW', rate: '1400', asOf: '2026-09-30', reason: '재무팀 기준' },
      }),
    )
  })
})
