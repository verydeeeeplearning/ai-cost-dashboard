import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  COOKIE_OBSERVATIONS,
  PrivacyNotice,
} from '@/presentation/components/platform/privacy-notice'

describe('PrivacyNotice', () => {
  it('정보, 목적, 위탁과 국외 이전, 삭제, 쿠키, 문의 절을 표시한다', () => {
    render(<PrivacyNotice />)
    for (const title of [
      '처리하는 정보',
      '처리 목적',
      '처리 위탁과 국외 이전',
      '보관 기간과 삭제',
      '쿠키와 브라우저 저장 정보',
      '문의',
    ]) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    }
    const processors = screen.getByRole('table', { name: '외부 처리자' })
    expect(within(processors).getByText('Clerk')).toBeInTheDocument()
    expect(within(processors).getByText('Neon')).toBeInTheDocument()
    expect(within(processors).getByText('Vercel')).toBeInTheDocument()
    expect(screen.getByText(/계정 삭제 시 이름과 이메일을 삭제한다/)).toBeInTheDocument()
  })

  it('쿠키 목록은 미연결 공개 화면의 로컬·운영 측정 결과와 같다', () => {
    expect(COOKIE_OBSERVATIONS.local).toEqual([])
    expect(COOKIE_OBSERVATIONS.production).toEqual([])
    render(<PrivacyNotice />)
    expect(screen.getByText(/2026-09-28.*공개 화면.*쿠키는 관찰되지 않았다/)).toBeVisible()
    expect(screen.getByText(/Clerk 연결 뒤.*다시 확인/)).toBeVisible()
  })
})
