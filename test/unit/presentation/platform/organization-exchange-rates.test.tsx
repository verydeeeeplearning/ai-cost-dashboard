import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FxRevisionDto, OrganizationFxDto } from '@/application/platform/dtos/exchange-rates'
import { OrganizationExchangeRates } from '@/presentation/components/platform/organization-exchange-rates'

const TODAY = '2026-10-01'

function revision(overrides: Partial<FxRevisionDto> = {}): FxRevisionDto {
  return {
    revisionId: '00000000-0000-4000-8000-00000000f001',
    from: 'USD',
    to: 'KRW',
    rate: '1355.4',
    asOf: '2026-09-30',
    provider: 'ECB',
    scope: 'public',
    createdAt: '2026-10-01T00:05:00.000Z',
    stale: false,
    ...overrides,
  }
}
const ECB = revision()
const MANUAL = revision({
  revisionId: '00000000-0000-4000-8000-00000000f003',
  rate: '1400',
  asOf: '2026-09-15',
  provider: 'organization',
  scope: 'organization',
  stale: true,
})
const EMPTY: OrganizationFxDto = {
  policy: { revisionId: null, generation: 0 },
  defaultRevision: null,
  items: [],
}

function renderTab(
  data: OrganizationFxDto = { ...EMPTY, items: [MANUAL] },
  publicItems: readonly FxRevisionDto[] | null = [ECB],
) {
  const onCreate = vi.fn(async () => undefined)
  const onSetDefault = vi.fn(async () => undefined)
  render(
    <OrganizationExchangeRates
      data={data}
      publicItems={publicItems}
      today={TODAY}
      onCreate={onCreate}
      onSetDefault={onSetDefault}
    />,
  )
  return { onCreate, onSetDefault }
}

describe('조직 설정의 환율 탭(2C 6-4, Task 6.11)', () => {
  it('기본 환율이 없으면 기준정보 환율을 사용한다고 표시하고, 수동 기준을 기준일·값·오래된 자료와 함께 표시한다', () => {
    // Act
    renderTab()

    // Assert
    expect(screen.getByText('기본 환율이 없다. 새 견적은 기준정보 환율을 사용한다.')).toBeVisible()
    const table = screen.getByRole('table', { name: '조직 수동 기준' })
    expect(within(table).getAllByRole('row')[1]!.textContent).toContain('2026-09-15')
    expect(within(table).getAllByRole('row')[1]!.textContent).toContain('1 USD = 1,400 KRW')
    expect(within(table).getAllByRole('row')[1]!.textContent).toContain('7일 초과')
  })

  it('기본 환율 선택지는 공개 ECB 개정과 조직 수동 기준이고, 바꾸면 현재 정책을 예상 값으로 전달한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onSetDefault } = renderTab({
      policy: { revisionId: MANUAL.revisionId, generation: 3 },
      defaultRevision: MANUAL,
      items: [MANUAL],
    })
    const select = screen.getByRole('combobox', { name: '기본 환율' })

    // Act
    await user.selectOptions(select, ECB.revisionId)
    await user.click(screen.getByRole('button', { name: '기본 환율 변경' }))

    // Assert
    expect(
      Array.from((select as HTMLSelectElement).options).map(({ textContent }) => textContent),
    ).toEqual([
      '기본 환율 없음(기준정보 환율)',
      'ECB 환율 · 1 USD = 1,355.4 KRW · 기준일 2026-09-30',
      '조직 수동 기준 · 1 USD = 1,400 KRW · 기준일 2026-09-15(7일 초과)',
    ])
    expect(onSetDefault).toHaveBeenCalledWith(MANUAL.revisionId, ECB.revisionId)
    expect(screen.getByText(/현재 기본 환율은 조직 수동 기준/)).toBeVisible()
  })

  it('수동 기준 추가는 양수 값, 오늘 이전의 기준일, 사유를 확인한 뒤에만 전달한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onCreate } = renderTab(EMPTY)

    // Act
    await user.type(screen.getByLabelText('1 USD당 KRW'), '0')
    await user.type(screen.getByLabelText('기준일'), '2026-10-02')
    await user.click(screen.getByRole('button', { name: '수동 기준 추가' }))
    const errors = screen.getAllByRole('alert').map(({ textContent }) => textContent)
    await user.clear(screen.getByLabelText('1 USD당 KRW'))
    await user.type(screen.getByLabelText('1 USD당 KRW'), '1,400.5')
    await user.clear(screen.getByLabelText('기준일'))
    await user.type(screen.getByLabelText('기준일'), '2026-09-30')
    await user.type(screen.getByLabelText('사유'), '재무팀 월말 기준')
    await user.click(screen.getByRole('button', { name: '수동 기준 추가' }))

    // Assert
    expect(errors).toEqual([
      '환율은 0보다 큰 숫자로 입력한다.',
      '기준일은 오늘(2026-10-01) 이전 날짜로 입력한다.',
      '사유를 입력한다.',
    ])
    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(onCreate).toHaveBeenCalledWith({
      rate: '1400.5',
      asOf: '2026-09-30',
      reason: '재무팀 월말 기준',
    })
  })

  it('다른 관리자가 먼저 바꿔 정책 변경이 실패하면 사유를 알리고, 공개 환율 조회 실패도 알린다', async () => {
    // Arrange
    const user = userEvent.setup()
    const onSetDefault = vi.fn(async () => {
      throw Object.assign(new Error('다른 사용자가 조직 기본 환율을 먼저 변경했다.'), {
        name: 'PlatformApiError',
        code: 'FX_POLICY_CONFLICT',
      })
    })
    render(
      <OrganizationExchangeRates
        data={{ ...EMPTY, items: [MANUAL] }}
        publicItems={null}
        today={TODAY}
        onCreate={vi.fn()}
        onSetDefault={onSetDefault}
      />,
    )

    // Act
    await user.selectOptions(screen.getByRole('combobox', { name: '기본 환율' }), MANUAL.revisionId)
    await user.click(screen.getByRole('button', { name: '기본 환율 변경' }))

    // Assert
    expect(
      screen.getByText('공개 ECB 환율을 불러오지 못했다. 조직 수동 기준만 선택할 수 있다.'),
    ).toBeVisible()
    expect(await screen.findByText('다른 사용자가 조직 기본 환율을 먼저 변경했다.')).toBeVisible()
  })
})
