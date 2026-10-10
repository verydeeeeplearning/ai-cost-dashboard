import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ServerProviderInputPanel } from '@/app/enterprise/server/server-provider-input-panel'
import { EnterpriseProviderInputApiClient } from '@/infrastructure/api-client/enterprise-provider-input-api-client'
import { providerHarness } from '../../../support/provider-offering'

beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})
afterEach(() => vi.restoreAllMocks())

async function setup(remember = true) {
  const h = providerHarness(),
    o = await h.create(),
    proof = h.addProof(o.offering.id, o.revision.id, 'price'),
    price = await h.price(o, proof.link),
    frozen = await h.freeze(o, price)
  const view = await h.service.read(h.ctx, h.scope, o.offering.id)
  const prefix = `provider-${h.scope.organizationId}-${h.scope.dataMode}`
  if (remember) {
    sessionStorage.setItem(`enterprise-server-ref:${prefix}-offering`, o.offering.id)
    sessionStorage.setItem(`enterprise-server-ref:${prefix}-input`, frozen.input.id)
  }
  const api = EnterpriseProviderInputApiClient.prototype
  vi.spyOn(api, 'list').mockResolvedValue([o.offering])
  vi.spyOn(api, 'read').mockResolvedValue(view)
  vi.spyOn(api, 'prices').mockResolvedValue({
    offering: { entityId: o.offering.id, revisionId: o.revision.id, hash: o.revision.payloadHash },
    prices: [price],
  })
  vi.spyOn(api, 'readFrozen').mockResolvedValue(frozen)
  return {
    h,
    o,
    view,
    price,
    frozen,
    prefix,
    api,
    props: { scope: h.scope, period: price.period, currency: 'USD' },
  }
}

it('공급 생성 API의 실제 identity 응답 뒤 상세를 다시 읽고 미평가 상태를 표시합니다', async () => {
  const f = await setup(false)
  vi.spyOn(f.api, 'create').mockResolvedValue(f.o)
  render(<ServerProviderInputPanel {...f.props} />)
  const save = screen.getByRole('button', { name: '새 합성 공급 상품 저장' })
  await waitFor(() => expect(save).toBeEnabled())
  fireEvent.click(save)
  await waitFor(() =>
    expect(f.api.read).toHaveBeenCalledWith(
      f.h.scope,
      f.o.offering.id,
      f.o.revision.id,
      expect.any(AbortSignal),
    ),
  )
  expect(await screen.findByTestId('provider-channel-status')).toHaveTextContent('점수 미평가')
})

it('복원한 고정 입력의 수량을 바꾸면 오래된 입력 기억을 지우고 재조회로 되살리지 않습니다', async () => {
  const f = await setup()
  render(<ServerProviderInputPanel {...f.props} />)
  await screen.findByTestId('provider-input-subtotal')
  fireEvent.change(screen.getByLabelText('공급 선언 사용량'), { target: { value: '12' } })
  expect(screen.queryByTestId('provider-input-subtotal')).not.toBeInTheDocument()
  expect(sessionStorage.getItem(`enterprise-server-ref:${f.prefix}-input`)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '현재 권한으로 공급 입력 다시 조회' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '공급 입력 고정 확인' })).toBeEnabled(),
  )
  expect(screen.getByLabelText('공급 선언 사용량')).toHaveValue('12')
  expect(f.api.readFrozen).toHaveBeenCalledTimes(1)
})

it('현재 읽기 실패는 고정 금액과 상품 이름을 제거하고 부모의 파생 원가도 비웁니다', async () => {
  const f = await setup(),
    onAccessFailure = vi.fn()
  render(<ServerProviderInputPanel {...f.props} onAccessFailure={onAccessFailure} />)
  await screen.findByTestId('provider-input-subtotal')
  vi.mocked(f.api.list).mockRejectedValue(new Error('현재 읽기 권한 없음'))
  fireEvent.click(screen.getByRole('button', { name: '현재 권한으로 공급 입력 다시 조회' }))
  await screen.findByText('현재 읽기 권한 없음')
  expect(screen.queryByTestId('provider-input-subtotal')).not.toBeInTheDocument()
  expect(screen.queryByRole('option', { name: /Synthetic supplier/ })).not.toBeInTheDocument()
  expect(onAccessFailure).toHaveBeenCalledOnce()
})

it('조직이 바뀌면 이전 조직의 고정 금액을 즉시 제거합니다', async () => {
  const f = await setup(),
    rendered = render(<ServerProviderInputPanel {...f.props} />)
  await screen.findByTestId('provider-input-subtotal')
  vi.mocked(f.api.list).mockReturnValue(new Promise(() => {}))
  await act(async () =>
    rendered.rerender(
      <ServerProviderInputPanel
        {...f.props}
        scope={{ ...f.h.scope, organizationId: '00000000-0000-4000-8000-000000000999' }}
      />,
    ),
  )
  expect(screen.queryByTestId('provider-input-subtotal')).not.toBeInTheDocument()
})

it('TC 문맥을 받아도 공급 근거에는 조직과 자료 모드만 보냅니다', async () => {
  const f = await setup()
  const record = vi.spyOn(f.api, 'recordPrice').mockResolvedValue(f.price)
  const scope = {
    ...f.h.scope,
    boundaryRevisionId: '00000000-0000-4000-8000-000000000777',
    policyVersion: 'tca-recognition/1',
  }
  render(<ServerProviderInputPanel {...f.props} scope={scope} />)
  await screen.findByTestId('provider-input-subtotal')
  fireEvent.change(screen.getByLabelText('공급 새 단가'), { target: { value: '6.88' } })
  fireEvent.change(screen.getByLabelText('공급 근거 고정 개정 ID'), {
    target: { value: '00000000-0000-4000-8000-000000000778' },
  })
  fireEvent.change(screen.getByLabelText('공급 적용성 고정 개정 ID'), {
    target: { value: '00000000-0000-4000-8000-000000000779' },
  })
  fireEvent.click(screen.getByRole('button', { name: '공급 가격 새 고정 개정 저장' }))
  await waitFor(() => expect(record).toHaveBeenCalledOnce())
  expect(record.mock.calls[0]![3].evidence.context).toEqual({ scope: 'organization', ...f.h.scope })
})
