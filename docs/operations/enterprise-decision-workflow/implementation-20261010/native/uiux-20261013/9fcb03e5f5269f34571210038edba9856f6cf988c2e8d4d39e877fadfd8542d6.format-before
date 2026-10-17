import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ScreenAction, ScreenNotice } from '@/presentation/enterprise/screen-primitives'
import { ContractScreen } from '@/presentation/enterprise/contract-screen'
import { createDemoCashPlan } from '@/application/enterprise/demo-economics'

it('안내 안의 문단과 목록을 브라우저가 다시 구성하지 않는 유효한 HTML로 제공합니다', () => {
  const markup = renderToStaticMarkup(
    <ScreenNotice title="현재 비교 제한">
      <p>저장 당시의 비교입니다.</p>
      <ul>
        <li>실행을 되돌렸습니다.</li>
      </ul>
    </ScreenNotice>,
  )
  const parsed = new DOMParser().parseFromString(markup, 'text/html')
  expect(parsed.querySelectorAll('p')).toHaveLength(1)
  expect(parsed.querySelector('li')?.textContent).toBe('실행을 되돌렸습니다.')
  expect(parsed.querySelector('p')?.parentElement).toBe(parsed.querySelector('ul')?.parentElement)
})

it.each([
  '전환 시점을 선택하세요.',
  '저장 중입니다.',
  '현재 권한으로 이 자료를 확인할 수 없습니다.',
  '고정 평가를 선택하세요.',
  '이 작업은 현재 연결되지 않았습니다.',
])('비활성 행동의 실제 사유를 title 없이 읽고 버튼과 연결합니다: %s', async (reason) => {
  const onClick = vi.fn()
  render(
    <ScreenAction unavailable unavailableReason={reason} onClick={onClick}>
      확인
    </ScreenAction>,
  )
  const button = screen.getByRole('button', { name: '확인' })
  expect(button).toBeDisabled()
  const descriptionId = button.getAttribute('aria-describedby')
  expect(descriptionId).toBeTruthy()
  const description = document.getElementById(descriptionId!)
  expect(description?.textContent).toBe(reason)
  expect(description).toBeVisible()
  await userEvent.setup().click(button)
  expect(onClick).not.toHaveBeenCalled()
})

it('여러 비활성 행동의 설명은 서로 다른 id로 연결합니다', () => {
  render(
    <>
      <ScreenAction unavailable unavailableReason="저장 중입니다.">
        저장
      </ScreenAction>
      <ScreenAction unavailable unavailableReason="대안을 선택하세요.">
        선택
      </ScreenAction>
    </>,
  )
  const saving = screen.getByRole('button', { name: '저장' }).getAttribute('aria-describedby')
  const choosing = screen.getByRole('button', { name: '선택' }).getAttribute('aria-describedby')
  expect(saving).toBeTruthy()
  expect(choosing).toBeTruthy()
  expect(saving).not.toBe(choosing)
})

it('전환 날짜 없는 실제 계약 화면은 날짜 선택 사유를 보여 줍니다', async () => {
  render(<ContractScreen dto={createDemoCashPlan()} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('tab', { name: '전환 시점 분석' }))
  const button = screen.getByRole('button', { name: '전환 시점 비교' })
  expect(button).toBeDisabled()
  expect(screen.getByText('전환 시점을 선택하세요.')).toBeVisible()
  expect(button).toHaveAccessibleDescription('전환 시점을 선택하세요.')
  expect(screen.queryByText('서버 기능이 연결되지 않았습니다.')).not.toBeInTheDocument()
})

it('활성 행동은 비활성 사유를 남기지 않고 한 번 실행합니다', async () => {
  const onClick = vi.fn()
  render(
    <ScreenAction unavailableReason="저장 중입니다." onClick={onClick}>
      저장
    </ScreenAction>,
  )
  const button = screen.getByRole('button', { name: '저장' })
  expect(button).not.toBeDisabled()
  expect(button).not.toHaveAttribute('aria-describedby')
  expect(screen.queryByText('저장 중입니다.')).not.toBeInTheDocument()
  await userEvent.setup().click(button)
  expect(onClick).toHaveBeenCalledTimes(1)
})
