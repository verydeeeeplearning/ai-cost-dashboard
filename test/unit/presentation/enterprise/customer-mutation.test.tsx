import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useCustomerMutation } from '@/app/enterprise-customer-mutation'

function Harness({
  scope = 'org-a',
  request,
  onSuccess,
  createKey,
}: {
  readonly scope?: string
  readonly request: (body: { name: string }, key: string, signal: AbortSignal) => Promise<string>
  readonly onSuccess: (value: string) => void
  readonly createKey: () => string
}) {
  const mutation = useCustomerMutation(scope, createKey)
  return (
    <div>
      <button
        type="button"
        disabled={mutation.pending}
        onClick={() => void mutation.run('save', { name: '첫 입력' }, request, onSuccess)}
      >
        저장
      </button>
      <button
        type="button"
        onClick={() => {
          mutation.inputChanged()
          void mutation.run('save', { name: '변경 입력' }, request, onSuccess)
        }}
      >
        입력 변경 저장
      </button>
      {mutation.error && <p role="alert">{mutation.error.code}</p>}
    </div>
  )
}
describe('고객 명령의 멱등 키·본문·범위', () => {
  it('실패한 동일 동작은 같은 키·본문으로 재시도하며 입력 변경은 새 키다', async () => {
    const user = userEvent.setup(),
      request = vi
        .fn()
        .mockRejectedValueOnce(
          Object.assign(new Error('잠시 실패'), {
            name: 'PlatformApiError',
            code: 'STORAGE_UNAVAILABLE',
          }),
        )
        .mockResolvedValue('저장됨'),
      onSuccess = vi.fn()
    let key = 0
    render(<Harness request={request} onSuccess={onSuccess} createKey={() => `key-${++key}`} />)
    await user.click(screen.getByRole('button', { name: '저장' }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce())
    expect(request.mock.calls[0]![1]).toBe(request.mock.calls[1]![1])
    expect(request.mock.calls[0]![0]).toEqual(request.mock.calls[1]![0])
    await user.click(screen.getByRole('button', { name: '입력 변경 저장' }))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(3))
    expect(request.mock.calls[2]![1]).not.toBe(request.mock.calls[1]![1])
  })
  it('범위가 교체되면 진행 요청을 취소하고 늦은 성공 navigation을 실행하지 않는다', async () => {
    let complete!: (value: string) => void, signal!: AbortSignal
    const request = vi.fn((_body: { name: string }, _key: string, passed: AbortSignal) => {
        signal = passed
        return new Promise<string>((resolve) => {
          complete = resolve
        })
      }),
      onSuccess = vi.fn(),
      createKey = () => 'fixed-key'
    const view = render(
      <Harness
        key="org-a"
        scope="org-a"
        request={request}
        onSuccess={onSuccess}
        createKey={createKey}
      />,
    )
    await userEvent.setup().click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(request).toHaveBeenCalledOnce())
    view.rerender(
      <Harness
        key="org-b"
        scope="org-b"
        request={request}
        onSuccess={onSuccess}
        createKey={createKey}
      />,
    )
    expect(signal.aborted).toBe(true)
    await act(async () => complete('이전 조직 결과'))
    expect(onSuccess).not.toHaveBeenCalled()
  })
})
