import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PlatformRoleUserDto } from '@/application/platform/dtos/platform-roles'
import {
  PlatformRoles,
  type PlatformRolesProps,
} from '@/presentation/components/platform/platform-roles'

const user: PlatformRoleUserDto = {
  user: {
    id: '00000000-0000-4000-8000-000000000914',
    email: 'publisher@example.com',
    displayName: '검토자',
  },
  roles: [],
}
const publisher: PlatformRoleUserDto = {
  ...user,
  roles: [
    {
      role: 'price_publisher',
      source: 'admin',
      grantedBy: '00000000-0000-4000-8000-000000000101',
      grantedAt: '2026-09-29T00:00:00Z',
    },
  ],
}
function props() {
  return {
    isAdmin: true,
    onLookup: vi.fn<PlatformRolesProps['onLookup']>().mockResolvedValue([user]),
    onChange: vi.fn<PlatformRolesProps['onChange']>().mockResolvedValue(publisher),
  }
}
async function lookup() {
  fireEvent.change(screen.getByRole('textbox', { name: '사용자 ID 또는 이메일' }), {
    target: { value: ' publisher@example.com ' },
  })
  fireEvent.click(screen.getByRole('button', { name: '조회' }))
  return screen.findByRole('table', { name: '플랫폼 역할' })
}
describe('플랫폼 가격 발행자 역할 관리', () => {
  it('관리자가 아니면 사용자 조회와 변경 버튼을 제공하지 않는다', () => {
    const p = props()
    render(<PlatformRoles {...p} isAdmin={false} />)
    expect(screen.getByRole('heading', { name: '플랫폼 역할 관리' })).toBeVisible()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByText('플랫폼 관리자 권한이 필요하다.')).toBeVisible()
    expect(p.onLookup).not.toHaveBeenCalled()
  })
  it('정확한 이메일로 조회하고 사유·확인을 거친 부여 결과를 표에 반영한다', async () => {
    const p = props()
    render(<PlatformRoles {...p} />)
    const table = await lookup()
    expect(p.onLookup).toHaveBeenCalledWith({ email: 'publisher@example.com' })
    expect(within(table).getByRole('button', { name: '가격 발행자 부여' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: '역할 변경 사유' }), {
      target: { value: ' 검토 담당자 ' },
    })
    fireEvent.click(within(table).getByRole('button', { name: '가격 발행자 부여' }))
    const dialog = screen.getByRole('alertdialog', { name: '가격 발행자 부여' })
    expect(within(dialog).getByRole('button', { name: '취소' })).toHaveFocus()
    fireEvent.click(within(dialog).getByRole('button', { name: '부여' }))
    await waitFor(() => expect(p.onChange).toHaveBeenCalledWith(user.user.id, true, '검토 담당자'))
    expect(await screen.findByRole('button', { name: '가격 발행자 회수' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('가격 발행자 역할을 부여했다.')
  })
  it('ID 조회와 Escape 취소는 역할을 변경하지 않고 원래 버튼으로 초점을 돌린다', async () => {
    const p = props()
    render(<PlatformRoles {...p} />)
    fireEvent.change(screen.getByRole('textbox', { name: '사용자 ID 또는 이메일' }), {
      target: { value: user.user.id },
    })
    fireEvent.click(screen.getByRole('button', { name: '조회' }))
    const grant = await screen.findByRole('button', { name: '가격 발행자 부여' })
    expect(p.onLookup).toHaveBeenCalledWith({ userId: user.user.id })
    fireEvent.change(screen.getByRole('textbox', { name: '역할 변경 사유' }), {
      target: { value: '검토 담당자' },
    })
    grant.focus()
    fireEvent.click(grant)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(grant).toHaveFocus()
    expect(p.onChange).not.toHaveBeenCalled()
  })
  it('수동 발행자만 회수하며 설정으로 부여한 역할은 읽기 상태로 표시한다', async () => {
    const p = props()
    p.onLookup.mockResolvedValue([
      { ...publisher, roles: publisher.roles.map((role) => ({ ...role, source: 'environment' })) },
    ])
    render(<PlatformRoles {...p} />)
    await lookup()
    expect(screen.queryByRole('button', { name: '가격 발행자 회수' })).not.toBeInTheDocument()
    expect(screen.getByText('설정에서 관리')).toBeVisible()
  })
  it('회수 요청은 false와 사유를 보내고 응답의 역할을 다시 표시한다', async () => {
    const p = props()
    p.onLookup.mockResolvedValue([publisher])
    p.onChange.mockResolvedValue(user)
    render(<PlatformRoles {...p} />)
    await lookup()
    fireEvent.change(screen.getByRole('textbox', { name: '역할 변경 사유' }), {
      target: { value: '담당 변경' },
    })
    fireEvent.click(screen.getByRole('button', { name: '가격 발행자 회수' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '회수' }))
    await waitFor(() => expect(p.onChange).toHaveBeenCalledWith(user.user.id, false, '담당 변경'))
    expect(await screen.findByRole('button', { name: '가격 발행자 부여' })).toBeVisible()
  })
  it('새 조회가 실패하면 이전 사용자의 결과를 제거하고 안전한 오류를 표시한다', async () => {
    const p = props()
    render(<PlatformRoles {...p} />)
    await lookup()
    p.onLookup.mockRejectedValue(new Error('비공개 내부 메시지'))
    fireEvent.click(screen.getByRole('button', { name: '조회' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByText('비공개 내부 메시지')).not.toBeInTheDocument()
  })
})
