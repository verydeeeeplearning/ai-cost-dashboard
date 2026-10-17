import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'

it('업무 오류를 먼저 읽고 원문 code·HTTP·requestId는 접힌 상세에 보존합니다', () => {
  const { container } = render(
    <ServerCommandErrorView
      error="현재 권한으로 이 자료를 확인할 수 없습니다. 현재 조회 권한을 다시 확인하세요."
      details={{ code: 'FORBIDDEN', status: 403, requestId: 'request-fixed' }}
    />,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('현재 권한')
  expect(screen.getByRole('alert')).not.toHaveTextContent('FORBIDDEN')
  const details = container.querySelector('details')!
  expect(details.open).toBe(false)
  expect(details).toHaveTextContent('FORBIDDEN')
  expect(details).toHaveTextContent('HTTP 403')
  expect(details).toHaveTextContent('request-fixed')
  expect(container).not.toHaveTextContent('입력 보존')
})

it('업무문장으로 바뀐 403도 구조화 원인으로 분류하고 자동 재시도 행동을 제공하지 않습니다', () => {
  render(
    <ServerCommandRecovery
      error="현재 권한으로 이 자료를 확인할 수 없습니다."
      errorDetails={{ code: 'FORBIDDEN', status: 403, requestId: null }}
      busy={false}
      onRead={() => {}}
      onRetry={() => {}}
    />,
  )
  const recovery = screen.getByRole('region', { name: '서버 상태 복구' })
  expect(within(recovery).getByRole('button', { name: '현재 조회 권한 다시 확인' })).toBeEnabled()
  expect(
    within(recovery).queryByRole('button', { name: /같은 요청 재시도/ }),
  ).not.toBeInTheDocument()
  expect(recovery).not.toHaveTextContent('입력을 보존했습니다')
})

it('빈 오류에는 안내와 기술 상세를 만들지 않습니다', () => {
  const { container } = render(<ServerCommandErrorView error="" />)
  expect(container).toBeEmptyDOMElement()
})
