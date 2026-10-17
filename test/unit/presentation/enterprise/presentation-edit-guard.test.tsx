// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { PresentationNavigationProvider } from '@/presentation/enterprise/presentation-navigation-context'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
function Editor({ dirty = false, busy = false }: { dirty?: boolean; busy?: boolean }) {
  usePresentationEditGuard(dirty, busy)
  return <a href="/other-case">다른 사례</a>
}
function mount(dirty: boolean, busy = false) {
  return render(
    <PresentationNavigationProvider value={{ homeHref: '/' }}>
      <Editor dirty={dirty} busy={busy} />
    </PresentationNavigationProvider>,
  )
}
describe('미저장 입력 이동', () => {
  it('복수 입력 중 저장이 진행되면 이동 확인보다 저장 결과 확인을 우선한다', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true),
      alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const view = render(
      <PresentationNavigationProvider value={{ homeHref: '/' }}>
        <Editor dirty />
        <Editor busy />
      </PresentationNavigationProvider>,
    )
    expect(
      view
        .getAllByRole('link')[0]!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    ).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
    expect(alert).toHaveBeenCalledTimes(1)
  })
  it('명시적으로 이동을 허용한 같은 사건에는 새로고침 경고를 다시 띄우지 않는다', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const view = mount(true)
    expect(
      view
        .getByRole('link')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    ).toBe(true)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  })
  it('별도 탭에서 근거를 열 때는 현재 입력을 버리는 것으로 처리하지 않는다', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const view = render(
      <PresentationNavigationProvider value={{ homeHref: '/' }}>
        <Editor dirty />
        <a href="/source" target="_blank">
          출처 열기
        </a>
      </PresentationNavigationProvider>,
    )
    expect(
      view
        .getByRole('link', { name: '출처 열기' })
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    ).toBe(true)
    expect(confirm).not.toHaveBeenCalled()
  })
  it('이동 취소가 입력 화면을 유지하고 명시적 폐기는 이동을 허용한다', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false),
      view = mount(true)
    expect(
      view
        .getByRole('link')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    ).toBe(false)
    confirm.mockReturnValue(true)
    expect(
      view
        .getByRole('link')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    ).toBe(true)
  })
  it('저장 중에는 다른 사례 이동을 차단한다', () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {}),
      view = mount(false, true)
    expect(
      view
        .getByRole('link')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    ).toBe(false)
    expect(alert).toHaveBeenCalled()
  })
  it('미저장 상태의 새로고침을 보호하고 정리 후에는 경고하지 않는다', () => {
    const view = mount(true),
      event = new Event('beforeunload', { cancelable: true })
    expect(window.dispatchEvent(event)).toBe(false)
    view.unmount()
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  })
  it('일반 화면에는 새 이동 제약을 적용하지 않는다', () => {
    const view = render(<Editor dirty busy />),
      confirm = vi.spyOn(window, 'confirm')
    expect(
      view
        .getByRole('link')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    ).toBe(true)
    expect(confirm).not.toHaveBeenCalled()
  })
})
