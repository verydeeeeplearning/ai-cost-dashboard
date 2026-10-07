import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { EnterpriseRequest } from '@/app/enterprise-request'

describe('전사 조회 범위 전환', () => {
  it('조직을 바꾸면 이전 내용을 제거하고 늦게 끝난 이전 응답을 버린다', async () => {
    let completeOld!: (value: string) => void
    let oldSignal!: AbortSignal
    const old = vi.fn((signal: AbortSignal) => {
      oldSignal = signal
      return new Promise<string>((resolve) => {
        completeOld = resolve
      })
    })
    const fresh = vi.fn(async () => '새 조직 자료')
    const renderValue = (value: string) => <p>{value}</p>
    const view = render(
      <EnterpriseRequest requestKey="actor-a/org-a/customer/service-a" load={old}>
        {renderValue}
      </EnterpriseRequest>,
    )
    await waitFor(() => expect(old).toHaveBeenCalledOnce())
    view.rerender(
      <EnterpriseRequest requestKey="actor-a/org-b/customer/service-b" load={fresh}>
        {renderValue}
      </EnterpriseRequest>,
    )
    expect(oldSignal.aborted).toBe(true)
    await screen.findByText('새 조직 자료')
    await act(async () => completeOld('이전 조직의 제한 자료'))
    expect(screen.queryByText('이전 조직의 제한 자료')).not.toBeInTheDocument()
    expect(screen.getByText('새 조직 자료')).toBeInTheDocument()
  })

  it('권한 문맥이 바뀌면 기존 자료를 숨기며 예외 원문을 노출하지 않는다', async () => {
    const ready = async () => '제한된 계약 내용'
    const unavailable = async () => {
      throw new Error('secret-database-uri')
    }
    const renderValue = (value: string) => <p>{value}</p>
    const view = render(
      <EnterpriseRequest requestKey="actor-a/org-a/admin" load={ready}>
        {renderValue}
      </EnterpriseRequest>,
    )
    await screen.findByText('제한된 계약 내용')
    view.rerender(
      <EnterpriseRequest requestKey="actor-a/org-a/viewer" load={unavailable}>
        {renderValue}
      </EnterpriseRequest>,
    )
    expect(screen.queryByText('제한된 계약 내용')).not.toBeInTheDocument()
    await screen.findByRole('alert')
    expect(screen.queryByText('secret-database-uri')).not.toBeInTheDocument()
  })
})
