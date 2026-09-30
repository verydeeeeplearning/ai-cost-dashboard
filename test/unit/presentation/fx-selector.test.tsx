import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FxRevisionDto } from '@/application/platform/dtos/exchange-rates'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError, failure, success } from '@/application/errors'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ContextBar } from '@/presentation/components/context-bar'
import { FxSelector, type FxSelectionServices } from '@/presentation/components/fx-selector'
import {
  fxSelectionOf,
  withFxRevision,
  withReleaseRate,
  withUserRate,
} from '@/presentation/view-models/fx-selection'
import { withDisplayCurrency } from '@/presentation/view-models/scenario-edits'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../support/application'

const TODAY = '2026-10-01'
const RELEASE_RATE = { currency: 'KRW', rate: '1300', asOf: '2026-09-25', sourceRef: 'Rates!KRW' }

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
const LATEST = revision()
const OLDER = revision({
  revisionId: '00000000-0000-4000-8000-00000000f002',
  rate: '1300.5',
  asOf: '2026-09-18',
  stale: true,
})
const MANUAL = revision({
  revisionId: '00000000-0000-4000-8000-00000000f003',
  rate: '1400',
  asOf: '2026-09-27',
  provider: 'organization',
  scope: 'organization',
})

const KRW = syntheticScenario({ displayCurrency: 'KRW' })

function renderSelector(
  scenario: ScenarioInput,
  list: FxSelectionServices['list'] = async () => ({
    items: [LATEST, OLDER, MANUAL],
    organizationDefault: null,
  }),
) {
  const onScenarioChange = vi.fn<(scenario: ScenarioInput) => void>()
  const view = render(
    <FxSelector
      scenario={scenario}
      source="USD"
      releaseRate={RELEASE_RATE}
      services={{ list }}
      today={TODAY}
      onScenarioChange={onScenarioChange}
    />,
  )
  return { onScenarioChange, view }
}

const selector = () => screen.getByRole('combobox', { name: '환율 기준' })
const optionTexts = () =>
  Array.from((selector() as HTMLSelectElement).options).map(({ textContent }) => textContent)

describe('환율 선택 입력의 변환(2C 6-4)', () => {
  it('개정을 선택하면 형식 5의 참조 선택에 개정 ID와 값을 고정하고, 사용자 입력 환율을 지운다', () => {
    // Act
    const selected = withFxRevision({ ...KRW, exchangeRate: '1500' }, LATEST, TODAY)

    // Assert
    expect(selected.schemaVersion).toBe(5)
    expect(selected.exchangeRate).toBeUndefined()
    expect(selected.references).toEqual({
      publicReleaseId: 'synthetic-release',
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: TODAY,
      exchangeRateRevisionId: LATEST.revisionId,
      exchangeRate: { rate: '1355.4', asOf: '2026-09-30', provider: 'ECB' },
      throughputSelections: [],
    })
    expect(fxSelectionOf(selected)).toEqual({
      revisionId: LATEST.revisionId,
      rate: '1355.4',
      asOf: '2026-09-30',
      provider: 'ECB',
    })
  })

  it('기존 참조 선택은 유지하고 환율만 바꾸며, 기준정보 환율·사용자 입력으로 돌아가면 개정 선택을 지운다', () => {
    // Arrange
    const selected = withFxRevision(withFxRevision(KRW, OLDER, TODAY), MANUAL, '2026-10-02')

    // Act
    const release = withReleaseRate(selected)
    const user = withUserRate(selected, '1450')

    // Assert
    expect(selected.references?.valuationDate).toBe(TODAY)
    expect(selected.references?.exchangeRate?.provider).toBe('organization')
    expect(release.references?.exchangeRateRevisionId).toBeNull()
    expect(release.references?.exchangeRate).toBeUndefined()
    expect(release.exchangeRate).toBeUndefined()
    expect(user).toMatchObject({ exchangeRate: '1450' })
    expect(fxSelectionOf(user)).toBeNull()
    expect(withUserRate(KRW, undefined)).toEqual(KRW)
  })
})

describe('환율 선택 화면(2C 6-4)', () => {
  it('기준정보 환율과 ECB·조직 수동 기준을 방향·값·기준일과 함께 선택지로 표시한다', async () => {
    // Act
    renderSelector(KRW)

    // Assert
    await waitFor(() => expect(optionTexts()).toHaveLength(4))
    expect(optionTexts()).toEqual([
      '기준정보 환율 · 1 USD = 1,300 KRW · 기준일 2026-09-25',
      'ECB 환율 · 1 USD = 1,355.4 KRW · 기준일 2026-09-30',
      'ECB 환율 · 1 USD = 1,300.5 KRW · 기준일 2026-09-18(7일 초과)',
      '조직 수동 기준 · 1 USD = 1,400 KRW · 기준일 2026-09-27',
    ])
    expect((selector() as HTMLSelectElement).value).toBe('release')
  })

  it('키보드로 개정을 선택하면 현재 편집 입력에 적용하고, 선택 칸의 초점을 유지한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onScenarioChange } = renderSelector(KRW)
    await waitFor(() => expect(optionTexts()).toHaveLength(4))

    // Act
    selector().focus()
    await user.selectOptions(selector(), `fx:${LATEST.revisionId}`)

    // Assert
    expect(onScenarioChange).toHaveBeenCalledTimes(1)
    expect(fxSelectionOf(onScenarioChange.mock.calls[0]![0])?.revisionId).toBe(LATEST.revisionId)
    expect(selector()).toHaveFocus()
  })

  it('기준일이 7일보다 오래된 개정을 선택한 견적은 경고하고, 최신 환율과 저장한 견적의 적용 환율을 구분한다', async () => {
    // Act
    renderSelector(withFxRevision(KRW, OLDER, TODAY))

    // Assert
    await waitFor(() => expect(optionTexts()).toHaveLength(4))
    expect(screen.getByText('선택한 환율의 기준일(2026-09-18)이 7일보다 오래되었다.')).toBeVisible()
    expect(
      screen.getByText(
        '이 견적의 적용 환율은 1 USD = 1,300.5 KRW(2026-09-18)이고, 현재 ECB 환율은 1 USD = 1,355.4 KRW(2026-09-30)다.',
      ),
    ).toBeVisible()
  })

  it('사용자 입력 환율은 기준일이 없다고 표시하고, 기준정보 환율을 고르면 사용자 입력을 지운다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onScenarioChange } = renderSelector({ ...KRW, exchangeRate: '1450' })
    await waitFor(() => expect(optionTexts()).toHaveLength(5))

    // Act
    await user.selectOptions(selector(), 'release')

    // Assert
    expect(optionTexts()[1]).toBe('직접 입력 · 1 USD = 1,450 KRW · 기준일 없음')
    expect(screen.getByText('직접 입력한 환율은 기준일이 없다.')).toBeVisible()
    expect(onScenarioChange.mock.calls[0]![0].exchangeRate).toBeUndefined()
  })

  it('목록 조회가 실패하면 알리고, 이 견적에 고정한 개정은 선택지로 유지한다', async () => {
    // Act
    renderSelector(withFxRevision(KRW, LATEST, TODAY), async () => {
      throw new Error('network')
    })

    // Assert
    expect(
      await screen.findByText('환율 목록을 불러오지 못했다. 이 견적의 선택은 그대로 유지한다.'),
    ).toBeVisible()
    expect(optionTexts()).toEqual([
      '기준정보 환율 · 1 USD = 1,300 KRW · 기준일 2026-09-25',
      'ECB 환율 · 1 USD = 1,355.4 KRW · 기준일 2026-09-30',
    ])
    expect((selector() as HTMLSelectElement).value).toBe(`fx:${LATEST.revisionId}`)
  })

  it('조직 기본 환율이 있으면 개정 선택지의 첫 항목으로 표시하고, 같은 개정을 다시 표시하지 않는다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onScenarioChange } = renderSelector(KRW, async () => ({
      items: [LATEST, MANUAL],
      organizationDefault: MANUAL,
    }))
    await waitFor(() => expect(optionTexts()).toHaveLength(3))

    // Act
    await user.selectOptions(selector(), `fx:${MANUAL.revisionId}`)

    // Assert
    expect(optionTexts()).toEqual([
      '기준정보 환율 · 1 USD = 1,300 KRW · 기준일 2026-09-25',
      '조직 기본 환율 · 조직 수동 기준 · 1 USD = 1,400 KRW · 기준일 2026-09-27',
      'ECB 환율 · 1 USD = 1,355.4 KRW · 기준일 2026-09-30',
    ])
    expect(fxSelectionOf(onScenarioChange.mock.calls[0]![0])?.revisionId).toBe(MANUAL.revisionId)
  })

  it('다른 통화의 개정은 선택지에 넣지 않는다', async () => {
    // Act
    renderSelector(KRW, async () => ({
      items: [LATEST, revision({ revisionId: 'x', to: 'JPY' })],
      organizationDefault: null,
    }))

    // Assert
    await waitFor(() => expect(optionTexts()).toHaveLength(2))
  })
})

describe('문맥 막대의 환율 기준(2C 6-4, Task 6.11)', () => {
  function renderBar(scenario: ScenarioInput) {
    const calculate = new CalculateScenario({
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
    })
    const onScenarioChange = vi.fn<(scenario: ScenarioInput) => void>()
    render(
      <ContextBar
        state={{ status: 'ready', scenario }}
        services={{
          calculateScenario: (input) => calculate.execute(input),
          exportCsv: async () =>
            failure(new ApplicationError('RELEASE_NOT_FOUND', '사용하지 않는다.')),
          switchWorkloadSet: async (input) => success(input),
          exchangeRates: { list: async () => ({ items: [LATEST], organizationDefault: null }) },
        }}
        buildShareUrl={() => 'https://example.test/?s=shared'}
        download={() => undefined}
        onScenarioChange={onScenarioChange}
      />,
    )
    return { onScenarioChange }
  }

  it('환산하는 표시 통화에는 환율 기준 선택을 표시하고, 기준정보 통화로 표시하면 표시하지 않는다', async () => {
    // Act
    renderBar(KRW)

    // Assert
    expect(await screen.findByRole('combobox', { name: '환율 기준' })).toBeVisible()
  })

  it('사용자 입력 환율을 적용하면 이 견적에 고정한 개정 선택을 지운다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onScenarioChange } = renderBar(withFxRevision(KRW, LATEST, TODAY))
    const input = await screen.findByRole('textbox', { name: /환율/ })

    // Act
    await user.type(input, '1450{Enter}')

    // Assert
    const changed = onScenarioChange.mock.calls.at(-1)![0]
    expect(changed.exchangeRate).toBe('1450')
    expect(fxSelectionOf(changed)).toBeNull()
  })

  it('표시 통화를 바꾸면 사용자 입력 환율과 개정 선택을 함께 지운다', () => {
    // Act
    const usd = withDisplayCurrency(withFxRevision(KRW, LATEST, TODAY), 'USD', 'USD')

    // Assert
    expect(usd.displayCurrency).toBeUndefined()
    expect(fxSelectionOf(usd)).toBeNull()
  })
})
