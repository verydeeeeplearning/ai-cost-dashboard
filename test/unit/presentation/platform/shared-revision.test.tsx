import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SharedRevision } from '@/presentation/components/platform/shared-revision'

describe('공개 개정본 보기', () => {
  it('공개 오류에는 링크가 없거나 폐기되었는지 구분하는 정보를 표시하지 않는다', () => {
    render(<SharedRevision revision={null} error />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      '링크를 열 수 없다. 링크가 폐기되었거나 주소가 잘못되었다.',
    )
  })
  it('공개 오류 화면은 새 링크 요청과 검토 홈 이동을 다음 행동으로 안내한다', () => {
    render(<SharedRevision revision={null} error />)
    expect(screen.getByText(/링크를 보낸 사람에게 새 링크를 요청/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '검토 홈' })).toHaveAttribute('href', '/')
  })
})
