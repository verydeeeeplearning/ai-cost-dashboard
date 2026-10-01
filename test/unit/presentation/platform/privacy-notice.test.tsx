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
      '공개 링크와 공유 링크',
      '브라우저 시나리오 가져오기',
      '백업과 복원',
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

  it('공개 범위, 입력 주소, 가져오기 삭제와 백업 보관 방식을 설명한다', () => {
    render(<PrivacyNotice />)
    expect(screen.getByText(/조직 이름과 작성자 정보는 공개하지 않는다/)).toBeVisible()
    expect(screen.getByText(/주소에 시나리오 입력을 포함/)).toBeVisible()
    expect(screen.getByText(/가져오기를 마친 뒤.*브라우저 사본.*삭제/)).toBeVisible()
    expect(screen.getByText(/암호화한 백업.*90일/)).toBeVisible()
    expect(screen.getByText(/백업을 복원하면.*계정 삭제/)).toBeVisible()
  })

  it('청구 실적 자료는 공급업체 키를 저장하지 않고, 원문 파일을 근거로 보관하며, 비밀 값이 있는 파일을 거부한다고 설명한다(2C 7-10)', () => {
    render(<PrivacyNotice />)
    expect(screen.getByRole('heading', { name: '청구 실적 자료' })).toBeInTheDocument()
    expect(
      screen.getByText(/공급업체 관리자 키는 서버 설정에만 두고.*저장하지 않는다/),
    ).toBeVisible()
    expect(screen.getByText(/원문 파일과 공급업체 응답을 근거로 보관/)).toBeVisible()
    expect(
      screen.getByText(/키 원문이나 이메일로 보이는 값이 있는 파일은 저장하지 않고 거부한다/),
    ).toBeVisible()
  })

  it('문의 절은 운영자 이메일을 메일 링크로 표시하고, 실적 자료의 보관 기간과 데이터 지역을 설명한다(2026-10-01)', () => {
    render(<PrivacyNotice />)
    const contact = screen.getByRole('link', { name: 'aquaphobian1@gmail.com' })
    expect(contact).toHaveAttribute('href', 'mailto:aquaphobian1@gmail.com')
    expect(screen.queryByText(/운영자 문의처를 확인 중이다/)).not.toBeInTheDocument()
    expect(
      screen.getByText(/실적 자료는 조직 관리자가 삭제를 요청할 때까지 보관한다/),
    ).toBeVisible()
  })

  it('쿠키 목록은 미연결 공개 화면의 로컬·운영 측정 결과와 같다', () => {
    expect(COOKIE_OBSERVATIONS.local).toEqual([])
    expect(COOKIE_OBSERVATIONS.production).toEqual([])
    render(<PrivacyNotice />)
    expect(screen.getByText(/2026-09-28.*공개 화면.*쿠키는 관찰되지 않았다/)).toBeVisible()
    expect(screen.getByText(/Clerk 연결 뒤.*다시 확인/)).toBeVisible()
  })
})
