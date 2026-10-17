import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AcpHeaderTools } from '@/presentation/components/acp-header-tools'
import {
  applyAcpTheme,
  resolveAcpTheme,
  THEME_BOOTSTRAP_SCRIPT,
} from '@/presentation/components/acp-theme'

afterEach(() => {
  vi.restoreAllMocks()
  document.documentElement.removeAttribute('data-theme')
})
describe('ACP 공통 헤더', () => {
  it('초기 스크립트는 저장소 오류에도 시스템 테마를 적용합니다', () => {
    const run = new Function('localStorage', 'window', 'document', THEME_BOOTSTRAP_SCRIPT)
    run(
      {
        getItem: () => {
          throw new Error('차단')
        },
      },
      { matchMedia: () => ({ matches: true }) },
      document,
    )
    expect(document.documentElement.dataset.theme).toBe('dark')
    run({ getItem: () => 'light' }, { matchMedia: () => ({ matches: true }) }, document)
    expect(document.documentElement.dataset.theme).toBe('light')
  })
  it('문맥 변경은 열린 자료를 닫고 늦은 이전 응답을 숨깁니다', () => {
    const old = {
      scopeKey: 'a',
      status: 'ready' as const,
      items: [{ id: '1', title: '이전 목록', reason: '근거' }],
    }
    const { rerender } = render(
      <AcpHeaderTools mode="enterprise" screen="D01" scopeKey="a" notifications={old} />,
    )
    fireEvent.click(screen.getByRole('button', { name: '알림' }))
    expect(screen.getByText('이전 목록')).toBeTruthy()
    rerender(<AcpHeaderTools mode="enterprise" screen="D01" scopeKey="b" notifications={old} />)
    expect(screen.queryByText('이전 목록')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '알림' }))
    expect(screen.queryByText('이전 목록')).toBeNull()
  })
  it('가이드는 현재 승인 범위를 설명하고 전체 안내를 제공합니다', () => {
    render(<AcpHeaderTools mode="enterprise" screen="D03" scopeKey="a" />)
    fireEvent.click(screen.getByRole('button', { name: '사용 가이드' }))
    expect(screen.getAllByText(/실제 지급이 아닙니다/)).toHaveLength(2)
    expect(screen.getByText('전체 사용 가이드')).toBeTruthy()
    expect(screen.getByText('결정·승인')).toBeTruthy()
    expect(screen.queryByText('D03')).toBeNull()
    expect(screen.getByText('고정 평가와 현재 선택이 같은 평가인지 확인합니다.')).toBeTruthy()
  })
  it('공개 분석의 시작 안내는 자료 조회와 적용 범위를 설명합니다', () => {
    render(<AcpHeaderTools mode="enterprise" screen="ANALYSIS" scopeKey="public" />)
    fireEvent.click(screen.getByRole('button', { name: '시작 안내' }))
    expect(screen.getByText('모델·GPU·가격 탭에서 비교할 자료를 선택합니다.')).toBeTruthy()
    expect(
      screen.getByText('출처와 기준일을 열어 가격 단위·지역·벤치마크 조건을 확인합니다.'),
    ).toBeTruthy()
    expect(screen.queryByText('ACP 자료 연결 상태와 업무 매핑을 확인합니다.')).toBeNull()
  })
  it('빈 알림은 현재 조회 범위로 한정해 설명합니다', () => {
    render(
      <AcpHeaderTools
        mode="enterprise"
        screen="D01"
        scopeKey="a"
        notifications={{
          scopeKey: 'a',
          status: 'ready',
          items: [],
          message: '첫 페이지 · 합성 시연',
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '알림' }))
    expect(screen.getByText('현재 조회 범위에서 확인할 알림이 없습니다.')).toBeTruthy()
    expect(screen.getByText('첫 페이지 · 합성 시연')).toBeTruthy()
  })
  it('저장 선택을 우선하고 저장 실패 시 현재 테마를 유지합니다', () => {
    expect(resolveAcpTheme('light', true)).toBe('light')
    expect(resolveAcpTheme(null, true)).toBe('dark')
    document.documentElement.dataset.theme = 'light'
    expect(
      applyAcpTheme('dark', document.documentElement, {
        setItem: () => {
          throw new Error('차단')
        },
      }),
    ).toBe(false)
    expect(document.documentElement.dataset.theme).toBe('light')
  })
  it('실제 알림만 표시하고 Escape 후 초점을 복원합니다', () => {
    const opened = vi.fn()
    render(
      <AcpHeaderTools
        mode="enterprise"
        screen="D03"
        scopeKey="a"
        onOpenNotifications={opened}
        notifications={{
          scopeKey: 'a',
          status: 'ready',
          items: [{ id: '1', title: '검토 요청', reason: '조건 확인' }],
        }}
      />,
    )
    const trigger = screen.getByRole('button', { name: '알림' })
    fireEvent.click(trigger)
    expect(opened).toHaveBeenCalledTimes(1)
    expect(screen.getByText('검토 요청')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('complementary'), { key: 'Escape' })
    expect(document.activeElement).toBe(trigger)
  })
  it('문맥이 다른 늦은 목록과 실패를 빈 목록으로 표시하지 않습니다', () => {
    const { rerender } = render(
      <AcpHeaderTools
        mode="enterprise"
        screen="D01"
        scopeKey="b"
        notifications={{
          scopeKey: 'a',
          status: 'ready',
          items: [{ id: '1', title: '이전 조직', reason: '이전 자료' }],
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '알림' }))
    expect(screen.queryByText('이전 조직')).toBeNull()
    rerender(
      <AcpHeaderTools
        mode="enterprise"
        screen="D01"
        scopeKey="b"
        notifications={{ scopeKey: 'b', status: 'error' }}
      />,
    )
    expect(screen.getByRole('alert').textContent).toContain('조회하지 못했습니다')
    expect(screen.queryByText('확인할 알림이 없습니다.')).toBeNull()
  })
})
