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
})
