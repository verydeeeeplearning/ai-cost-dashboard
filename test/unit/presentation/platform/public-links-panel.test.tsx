import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PublicLinksPanel } from '@/presentation/components/platform/public-links-panel'
import type { PublicLinkDto } from '@/application/platform/dtos/sharing'

const link: PublicLinkDto = {
  id: 'link',
  revisionId: 'revision',
  createdBy: { id: 'user', displayName: '편집자' },
  createdAt: '2026-09-28T00:00:00Z',
  revokedBy: null,
  revokedAt: null,
}
describe('공개 링크 관리', () => {
  it('안내 확인 뒤 발급하고, 창을 닫으면 주소를 다시 표시하지 않는다', async () => {
    render(
      <PublicLinksPanel
        links={[]}
        canIssue
        canRevoke
        onIssue={vi.fn(async () => ({
          link,
          token: 'fixture-token',
          url: 'https://example.test/shared#link=fixture-token',
        }))}
        onRevoke={vi.fn(async () => undefined)}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '공개 링크 발급' }))
    expect(screen.getByRole('button', { name: '발급하기' })).toBeDisabled()
    expect(screen.getByText(/링크를 아는 사람은 로그인 없이/)).toBeInTheDocument()
    expect(screen.getByText(/입력 이름·메모는 자동으로 익명화하지 않는다/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: '공개 범위를 확인했다' }))
    fireEvent.click(screen.getByRole('button', { name: '발급하기' }))
    expect(await screen.findByRole('textbox', { name: '공개 링크 주소' })).toHaveValue(
      'https://example.test/shared#link=fixture-token',
    )
    fireEvent.click(screen.getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('textbox', { name: '공개 링크 주소' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '공개 링크 발급' }))
    expect(screen.queryByRole('textbox', { name: '공개 링크 주소' })).not.toBeInTheDocument()
  })
  it('멱등 재전송으로 주소를 다시 얻을 수 없으면, 새 발급을 안내한다', async () => {
    render(
      <PublicLinksPanel
        links={[link]}
        canIssue
        canRevoke
        onIssue={async () => ({ link, token: null, url: null })}
        onRevoke={vi.fn(async () => undefined)}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '공개 링크 발급' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '공개 범위를 확인했다' }))
    fireEvent.click(screen.getByRole('button', { name: '발급하기' }))
    expect(
      await screen.findByText('주소는 다시 표시할 수 없다. 창을 닫은 뒤 새 링크를 발급한다.'),
    ).toBeInTheDocument()
  })
})
