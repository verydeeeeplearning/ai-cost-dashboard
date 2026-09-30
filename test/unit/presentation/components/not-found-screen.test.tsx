import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NotFoundScreen } from '@/presentation/components/not-found-screen'

describe('NotFoundScreen', () => {
  it('한국어 안내와 의사결정 요약으로 이동하는 링크를 표시하고, 로그인이 필요한 화면의 사용 조건을 안내한다', () => {
    // Act
    render(<NotFoundScreen />)

    // Assert
    expect(
      screen.getByRole('heading', { level: 1, name: '요청한 화면을 찾을 수 없다' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '의사결정 요약으로 이동' })).toHaveAttribute(
      'href',
      '/',
    )
    expect(
      screen.getByText(
        '프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.',
      ),
    ).toBeInTheDocument()
  })
})
