import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { SavedScenarioResultDto } from '@/application/dtos/scenario-library'
import {
  ApplicationError,
  failure,
  success,
  type ApplicationErrorCode,
  type Result,
} from '@/application/errors'
import {
  ScenarioLibrary,
  type ScenarioLibraryServices,
} from '@/presentation/components/scenario-library'
import {
  FakeScenarioRepository,
  syntheticScenario,
  withParticipation,
} from '../../../support/application'
import { libraryServices, savedEntry } from '../../../support/presentation'

interface RenderOptions {
  readonly repository?: FakeScenarioRepository
  readonly services?: ScenarioLibraryServices
  /** null이면 현재 시나리오가 없는 상태다. */
  readonly scenario?: ScenarioInput | null
  readonly initialName?: string
}

function renderLibrary(options: RenderOptions = {}) {
  const repository = options.repository ?? new FakeScenarioRepository()
  const props = {
    scenario: options.scenario === null ? undefined : (options.scenario ?? syntheticScenario()),
    services: options.services ?? libraryServices(repository),
    initialName: options.initialName ?? '',
    onSaved: vi.fn(),
    onLoaded: vi.fn(),
    onClose: vi.fn(),
  }
  const view = render(<ScenarioLibrary {...props} />)
  return { repository, unmount: view.unmount, ...props }
}

/** 두 항목이 있는 저장소다. B안이 최근에 저장한 항목이다. */
function twoEntries() {
  const repository = new FakeScenarioRepository()
  repository.entries.set(
    'plan-a',
    savedEntry('plan-a', 'A안', new Date(2026, 8, 24, 9, 30).toISOString()),
  )
  repository.entries.set(
    'plan-b',
    savedEntry(
      'plan-b',
      'B안',
      new Date(2026, 8, 25, 14, 5).toISOString(),
      syntheticScenario({ pricingCondition: 'on_demand' }),
    ),
  )
  return repository
}

const dialog = () => screen.getByRole('dialog', { name: '시나리오 저장·불러오기' })
const nameInput = () => screen.getByRole('textbox', { name: '시나리오 이름' })
const saveButton = () => screen.getByRole('button', { name: '저장' })

async function entries() {
  const list = await screen.findByRole('list', { name: '저장한 시나리오' })
  return within(list).findAllByRole('listitem')
}

async function entry(name: string) {
  const found = (await entries()).find(
    (item) => within(item).queryByText(name, { exact: true }) !== null,
  )
  if (found === undefined) {
    throw new Error(`목록에 ${name} 항목이 없다.`)
  }
  return found
}

describe('ScenarioLibrary 목록', () => {
  it('저장한 시나리오를 최근에 저장한 순서로 이름과 저장 시각과 함께 표시한다', async () => {
    // Act
    renderLibrary({ repository: twoEntries() })

    // Assert
    const [first, second] = await entries()
    expect(within(first as HTMLElement).getByText('B안')).toBeVisible()
    expect(within(first as HTMLElement).getByText('2026-09-25 14:05 저장')).toBeVisible()
    expect(within(second as HTMLElement).getByText('A안')).toBeVisible()
    expect(within(second as HTMLElement).getByText('2026-09-24 09:30 저장')).toBeVisible()
  })

  it('저장한 시나리오가 없으면 빈 목록임을 알리고, 저장한 시나리오는 이 브라우저에만 보관한다고 안내한다', async () => {
    // Act
    renderLibrary()

    // Assert
    expect(await within(dialog()).findByText('저장한 시나리오가 없다.')).toBeVisible()
    expect(dialog()).toHaveTextContent(
      '저장한 시나리오는 이 브라우저에만 보관한다. 다른 브라우저나 기기에서는 볼 수 없고, 브라우저 데이터를 삭제하면 함께 삭제된다.',
    )
    expect(dialog()).toHaveTextContent(
      '불러오면 현재 시나리오를 바꾼다. 현재 시나리오를 보관하려면 먼저 저장한다.',
    )
  })

  it('읽을 수 없는 저장 항목은 목록에서 제외하고 개수를 알린다', async () => {
    // Arrange
    const repository = twoEntries()
    repository.corruptCount = 2

    // Act
    renderLibrary({ repository })

    // Assert
    expect(
      await within(dialog()).findByText('읽을 수 없는 저장 항목 2개는 목록에서 제외했다.'),
    ).toBeVisible()
    expect(await entries()).toHaveLength(2)
  })

  it('브라우저 저장소를 사용할 수 없으면 목록 대신 사유를 알리고, 저장해도 사유를 알린다', async () => {
    // Arrange
    const repository = new FakeScenarioRepository()
    repository.unavailable = true
    const user = userEvent.setup()
    renderLibrary({ repository })
    expect(
      await within(dialog()).findByText(
        '브라우저 저장소를 사용할 수 없어 저장한 시나리오를 표시할 수 없다. 개인 정보 보호 모드이거나 브라우저가 저장소 접근을 차단했을 수 있다.',
      ),
    ).toBeVisible()

    // Act
    await user.type(nameInput(), '예산 검토안')
    await user.click(saveButton())

    // Assert
    expect(
      await within(dialog()).findByText(
        '브라우저 저장소를 사용할 수 없어 저장하지 않았다. 개인 정보 보호 모드이거나 저장 공간이 부족할 수 있다.',
      ),
    ).toBeVisible()
  })
})

describe('ScenarioLibrary 저장', () => {
  it('다른 탭이 방금 저장한 항목을 삭제하면, 저장 성공 알림을 지운다', async () => {
    const repository = new FakeScenarioRepository()
    renderLibrary({ repository })
    const user = userEvent.setup()
    await user.type(nameInput(), '삭제 대상')
    await user.click(saveButton())
    await within(dialog()).findByText("'삭제 대상' 시나리오를 저장했다.")
    repository.entries.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: 'ai-cost-dashboard:scenario:deleted' }))
    await within(dialog()).findByText('저장한 시나리오가 없다.')
    expect(within(dialog()).queryByText("'삭제 대상' 시나리오를 저장했다.")).toBeNull()
  })
  it('이름을 붙여 현재 시나리오를 저장하면 목록에 추가하고 저장했음을 알린다', async () => {
    // Arrange
    const scenario = syntheticScenario({ pricingCondition: 'on_demand' })
    const { repository, onSaved } = renderLibrary({ scenario })
    const user = userEvent.setup()
    await within(dialog()).findByText('저장한 시나리오가 없다.')

    // Act
    await user.type(nameInput(), '  예산 검토안 ')
    await user.click(saveButton())

    // Assert
    const message = await within(dialog()).findByText("'예산 검토안' 시나리오를 저장했다.")
    expect(message).toHaveAttribute('role', 'status')
    expect(await entry('예산 검토안')).toBeVisible()
    expect(repository.entries.get('scenario-1')?.scenario).toEqual(scenario)
    expect(onSaved).toHaveBeenCalledWith({
      id: 'scenario-1',
      name: '예산 검토안',
      savedAt: '2026-09-26T09:00:00.000Z',
      replaced: false,
    })
  })

  it('이름 칸에 전달받은 이름을 채운다', () => {
    // Act
    renderLibrary({ initialName: '예산 검토안' })

    // Assert
    expect(nameInput()).toHaveValue('예산 검토안')
  })

  it('이름 입력 칸은 100자까지 입력할 수 있다', () => {
    // Act
    renderLibrary()

    // Assert
    expect(nameInput()).toHaveAttribute('maxLength', '100')
  })

  it('이름을 입력하지 않으면 저장하지 않고 입력 칸에 사유를 연결하며, 이름을 입력하면 사유를 지운다', async () => {
    // Arrange
    const { repository } = renderLibrary()
    const user = userEvent.setup()

    // Act
    await user.type(nameInput(), '   ')
    await user.click(saveButton())

    // Assert
    await waitFor(() => expect(nameInput()).toHaveAttribute('aria-invalid', 'true'))
    expect(nameInput()).toHaveAccessibleDescription('시나리오 이름을 입력한다.')
    // 이름 칸에서 Enter로 저장하면 초점이 옮겨지지 않으므로, 오류 문구를 알림으로도 전달한다.
    expect(screen.getByRole('alert')).toHaveTextContent('시나리오 이름을 입력한다.')
    expect(repository.entries.size).toBe(0)
    await user.type(nameInput(), 'A')
    expect(nameInput()).toHaveAttribute('aria-invalid', 'false')
    expect(nameInput()).not.toHaveAccessibleDescription('시나리오 이름을 입력한다.')
  })

  it('현재 시나리오에 계산할 수 없는 입력이 있으면 저장하지 않고 사유를 알린다', async () => {
    // Arrange
    const { repository } = renderLibrary({
      scenario: withParticipation(syntheticScenario(), { chat: { Y1: '1.5', Y2: '0.5' } }),
    })
    const user = userEvent.setup()

    // Act
    await user.type(nameInput(), '예산 검토안')
    await user.click(saveButton())

    // Assert
    expect(
      await within(dialog()).findByText(
        '현재 시나리오에 계산할 수 없는 입력이 있어 저장하지 않았다. 입력 오류를 고친 뒤 저장한다.',
      ),
    ).toBeVisible()
    expect(nameInput()).toHaveAttribute('aria-invalid', 'false')
    expect(repository.entries.size).toBe(0)
  })

  it('같은 이름의 시나리오가 있으면 바꿀지 묻고, 바꿔 저장하면 같은 항목을 현재 시나리오로 바꾼다', async () => {
    // Arrange
    const repository = twoEntries()
    const scenario = syntheticScenario({ pricingCondition: 'on_demand' })
    const { onSaved } = renderLibrary({ repository, scenario })
    const user = userEvent.setup()
    await user.type(nameInput(), 'A안')
    await user.click(saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "'A안' 이름의 시나리오가 이미 있다. 저장한 시나리오를 현재 시나리오로 바꿀 수 있다.",
    )
    expect(repository.entries.get('plan-a')?.scenario).toEqual(syntheticScenario())

    // Act
    await user.click(screen.getByRole('button', { name: '바꿔 저장' }))

    // Assert
    expect(
      await within(dialog()).findByText("'A안' 시나리오를 현재 시나리오로 바꿨다."),
    ).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
    // 초점을 가진 '바꿔 저장' 버튼이 사라지므로 이름 칸으로 초점을 옮긴다.
    expect(nameInput()).toHaveFocus()
    expect(repository.entries.size).toBe(2)
    expect(repository.entries.get('plan-a')?.scenario).toEqual(scenario)
    expect(onSaved).toHaveBeenCalledWith({
      id: 'plan-a',
      name: 'A안',
      savedAt: '2026-09-26T09:00:00.000Z',
      replaced: true,
    })
  })

  it('바꿀지 묻는 동안 다른 곳에서 그 시나리오를 삭제하고 바꿔 저장하면, 새로 저장했다고 알린다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository, scenario: syntheticScenario({ pricingCondition: 'on_demand' }) })
    const user = userEvent.setup()
    await user.type(nameInput(), 'A안')
    await user.click(saveButton())
    await screen.findByRole('alert')
    repository.entries.delete('plan-a')

    // Act
    await user.click(screen.getByRole('button', { name: '바꿔 저장' }))

    // Assert
    expect(await within(dialog()).findByText("'A안' 시나리오를 저장했다.")).toBeVisible()
    expect(await entry('A안')).toBeVisible()
  })

  it('바꾸기를 취소하거나 이름을 고치면 묻는 안내를 닫고 저장한 시나리오를 바꾸지 않는다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository, scenario: syntheticScenario({ pricingCondition: 'on_demand' }) })
    const user = userEvent.setup()
    await user.type(nameInput(), 'A안')
    await user.click(saveButton())
    await screen.findByRole('alert')

    // Act: 취소
    await user.click(screen.getByRole('button', { name: '취소' }))

    // Assert
    expect(screen.queryByRole('alert')).toBeNull()
    expect(nameInput()).toHaveFocus()

    // Act: 이름 수정
    await user.click(saveButton())
    await screen.findByRole('alert')
    await user.type(nameInput(), ' 수정')

    // Assert
    expect(screen.queryByRole('alert')).toBeNull()
    expect(repository.entries.get('plan-a')?.scenario).toEqual(syntheticScenario())
  })

  it('저장이 끝나기 전에는 다시 저장하지 않는다', async () => {
    // Arrange
    const repository = new FakeScenarioRepository()
    let finish: (result: Result<SavedScenarioResultDto>) => void = () => undefined
    const saveScenario = vi.fn(
      () =>
        new Promise<Result<SavedScenarioResultDto>>((resolve) => {
          finish = resolve
        }),
    )
    renderLibrary({ services: { ...libraryServices(repository), saveScenario } })
    const user = userEvent.setup()
    await user.type(nameInput(), '예산 검토안')

    // Act
    await user.click(saveButton())
    await user.click(saveButton())
    repository.entries.set(
      'scenario-1',
      savedEntry('scenario-1', '예산 검토안', '2026-09-26T09:00:00.000Z'),
    )
    finish(
      success({
        id: 'scenario-1',
        name: '예산 검토안',
        savedAt: '2026-09-26T09:00:00.000Z',
        replaced: false,
      }),
    )

    // Assert
    expect(await within(dialog()).findByText("'예산 검토안' 시나리오를 저장했다.")).toBeVisible()
    expect(saveScenario).toHaveBeenCalledOnce()
  })

  it('저장한 뒤 같은 이름과 같은 시나리오로 다시 저장하면 저장소를 다시 호출하지 않고 저장했다는 알림을 유지한다', async () => {
    // Arrange: 사람이 '저장'을 더블 클릭하면 첫 저장이 끝난 뒤 두 번째 누름이 도착한다.
    const repository = new FakeScenarioRepository()
    const services = libraryServices(repository)
    const saveScenario = vi.fn(services.saveScenario)
    renderLibrary({ services: { ...services, saveScenario } })
    const user = userEvent.setup()
    await user.type(nameInput(), ' 예산 검토안')
    await user.click(saveButton())
    await within(dialog()).findByText("'예산 검토안' 시나리오를 저장했다.")

    // Act
    await user.click(saveButton())

    // Assert
    expect(within(dialog()).getByText("'예산 검토안' 시나리오를 저장했다.")).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(saveScenario).toHaveBeenCalledOnce()
    expect(repository.entries.size).toBe(1)
  })

  it('저장한 뒤 빈 이름 오류를 거쳐 같은 이름으로 다시 저장하면 저장소를 다시 호출하지 않고 저장했다는 알림을 다시 표시한다', async () => {
    // Arrange
    const repository = new FakeScenarioRepository()
    const services = libraryServices(repository)
    const saveScenario = vi.fn(services.saveScenario)
    renderLibrary({ services: { ...services, saveScenario } })
    const user = userEvent.setup()
    await user.type(nameInput(), 'A안')
    await user.click(saveButton())
    await within(dialog()).findByText("'A안' 시나리오를 저장했다.")
    await user.clear(nameInput())
    await user.click(saveButton())
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      '시나리오 이름을 입력한다.',
    )
    expect(within(dialog()).queryByText("'A안' 시나리오를 저장했다.")).toBeNull()

    // Act
    await user.type(nameInput(), 'A안')
    await user.click(saveButton())

    // Assert
    expect(within(dialog()).getByText("'A안' 시나리오를 저장했다.")).toBeVisible()
    expect(within(dialog()).queryByRole('alert')).toBeNull()
    expect(saveScenario).toHaveBeenCalledTimes(2)
    expect(repository.entries.size).toBe(1)
  })

  it('다른 탭이 방금 저장한 항목을 다른 시나리오로 바꿔 저장하면, 같은 이름으로 다시 저장할 때 바꿀지 묻는다', async () => {
    // Arrange
    const repository = new FakeScenarioRepository()
    const services = libraryServices(repository)
    const saveScenario = vi.fn(services.saveScenario)
    renderLibrary({ services: { ...services, saveScenario } })
    const user = userEvent.setup()
    await user.type(nameInput(), '공동 검토안')
    await user.click(saveButton())
    await within(dialog()).findByText("'공동 검토안' 시나리오를 저장했다.")
    const [id] = [...repository.entries.keys()]
    if (id === undefined) throw new Error('저장한 항목이 없다')
    // 다른 탭이 같은 항목을 원화 표시 시나리오로 바꿔 저장한다.
    repository.entries.set(
      id,
      savedEntry(
        id,
        '공동 검토안',
        new Date(2026, 8, 27, 10, 0).toISOString(),
        syntheticScenario({ displayCurrency: 'KRW' }),
      ),
    )
    window.dispatchEvent(new StorageEvent('storage', { key: `ai-cost-dashboard:scenario:${id}` }))
    await waitFor(async () =>
      expect(await entry('공동 검토안')).toHaveTextContent('2026-09-27 10:00'),
    )
    expect(within(dialog()).queryByText("'공동 검토안' 시나리오를 저장했다.")).toBeNull()

    // Act
    await user.click(saveButton())

    // Assert
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      "'공동 검토안' 이름의 시나리오가 이미 있다.",
    )
    expect(saveScenario).toHaveBeenCalledTimes(2)
  })

  it('저장한 항목을 삭제하거나 이름을 고치면 같은 시나리오도 다시 저장한다', async () => {
    // Arrange
    const repository = new FakeScenarioRepository()
    const services = libraryServices(repository)
    const saveScenario = vi.fn(services.saveScenario)
    renderLibrary({ services: { ...services, saveScenario } })
    const user = userEvent.setup()
    await user.type(nameInput(), '예산 검토안')
    await user.click(saveButton())
    const row = await entry('예산 검토안')
    await user.click(within(row).getByRole('button', { name: '삭제' }))
    await user.click(within(row).getByRole('button', { name: '삭제 확인' }))
    await within(dialog()).findByText("'예산 검토안' 시나리오를 삭제했다.")

    // Act: 삭제한 뒤 저장
    await user.click(saveButton())

    // Assert
    expect(await entry('예산 검토안')).toBeVisible()
    expect(saveScenario).toHaveBeenCalledTimes(2)

    // Act: 이름을 고친 뒤 저장
    await user.type(nameInput(), ' 2')
    await user.click(saveButton())

    // Assert
    expect(await entry('예산 검토안 2')).toBeVisible()
    expect(saveScenario).toHaveBeenCalledTimes(3)
  })

  it('현재 시나리오가 없으면 저장 양식 없이 저장한 시나리오를 불러올 수 있다', async () => {
    // Arrange
    const { onLoaded } = renderLibrary({ repository: twoEntries(), scenario: null })

    // Act
    await userEvent.click(within(await entry('A안')).getByRole('button', { name: '불러오기' }))

    // Assert
    await waitFor(() => expect(onLoaded).toHaveBeenCalledOnce())
    expect(screen.queryByRole('textbox', { name: '시나리오 이름' })).toBeNull()
    expect(dialog()).toHaveTextContent(
      '현재 시나리오를 준비하지 못해 저장할 수 없다. 저장한 시나리오는 불러올 수 있다.',
    )
  })
})

describe('ScenarioLibrary 불러오기와 삭제', () => {
  it('불러오기를 누르면 저장한 시나리오를 검사한 뒤 전달한다', async () => {
    // Arrange
    const { onLoaded } = renderLibrary({ repository: twoEntries() })

    // Act
    await userEvent.click(within(await entry('B안')).getByRole('button', { name: '불러오기' }))

    // Assert
    await waitFor(() =>
      expect(onLoaded).toHaveBeenCalledWith({
        id: 'plan-b',
        name: 'B안',
        savedAt: new Date(2026, 8, 25, 14, 5).toISOString(),
        scenario: syntheticScenario({ pricingCondition: 'on_demand' }),
      }),
    )
  })

  it('다른 탭에서 브라우저 저장소를 바꾸면 목록을 다시 읽는다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository })
    expect(await entries()).toHaveLength(2)
    repository.entries.set(
      'plan-c',
      savedEntry('plan-c', 'C안', new Date(2026, 8, 26, 8, 0).toISOString()),
    )

    // Act
    window.dispatchEvent(new StorageEvent('storage', { key: 'ai-cost-dashboard:scenario:plan-c' }))

    // Assert
    await waitFor(async () => expect(await entries()).toHaveLength(3))
    expect(await entry('C안')).toBeVisible()
  })

  it('다른 탭이 초점을 가진 항목을 삭제하면 목록을 다시 읽고 목록 제목으로 초점을 옮긴다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository })
    const load = within(await entry('A안')).getByRole('button', { name: '불러오기' })
    load.focus()
    repository.entries.delete('plan-a')

    // Act
    window.dispatchEvent(new StorageEvent('storage', { key: 'ai-cost-dashboard:scenario:plan-a' }))

    // Assert
    await waitFor(async () => expect(await entries()).toHaveLength(1))
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: '저장한 시나리오' })).toHaveFocus(),
    )
  })

  it('다른 탭이 초점이 없는 항목을 삭제하면 초점을 그대로 둔다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository })
    within(await entry('B안'))
      .getByRole('button', { name: '불러오기' })
      .focus()
    repository.entries.delete('plan-a')

    // Act
    window.dispatchEvent(new StorageEvent('storage', { key: 'ai-cost-dashboard:scenario:plan-a' }))

    // Assert
    await waitFor(async () => expect(await entries()).toHaveLength(1))
    expect(within(await entry('B안')).getByRole('button', { name: '불러오기' })).toHaveFocus()
  })

  it('이름 칸에 초점이 있을 때 다른 탭이 항목을 삭제해도 초점을 이름 칸에 그대로 둔다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository })
    expect(await entries()).toHaveLength(2)
    nameInput().focus()
    repository.entries.delete('plan-a')

    // Act
    window.dispatchEvent(new StorageEvent('storage', { key: 'ai-cost-dashboard:scenario:plan-a' }))

    // Assert
    await waitFor(async () => expect(await entries()).toHaveLength(1))
    expect(nameInput()).toHaveFocus()
  })

  it('불러오기와 삭제 버튼은 항목의 이름으로 설명한다', async () => {
    // Act
    renderLibrary({ repository: twoEntries() })

    // Assert
    const row = await entry('A안')
    expect(within(row).getByRole('button', { name: '불러오기' })).toHaveAccessibleDescription('A안')
    expect(within(row).getByRole('button', { name: '삭제' })).toHaveAccessibleDescription('A안')
  })

  it('지금의 계산 규칙으로 계산할 수 없는 시나리오는 전달하지 않고 사유를 알린다', async () => {
    // Arrange
    const repository = new FakeScenarioRepository()
    repository.entries.set(
      'plan-a',
      savedEntry(
        'plan-a',
        'A안',
        '2026-09-20T09:00:00.000Z',
        withParticipation(syntheticScenario(), { chat: { Y1: '1.5', Y2: '0.5' } }),
      ),
    )
    const { onLoaded } = renderLibrary({ repository })

    // Act
    await userEvent.click(within(await entry('A안')).getByRole('button', { name: '불러오기' }))

    // Assert
    expect(
      await within(dialog()).findByText(
        '지금의 기준정보나 계산 규칙으로 계산할 수 없는 시나리오라 불러오지 않았다(INVALID_SCENARIO).',
      ),
    ).toBeVisible()
    expect(onLoaded).not.toHaveBeenCalled()
  })

  it('다른 곳에서 삭제한 시나리오를 불러오면 사유를 알리고 목록을 다시 표시한다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository })
    const row = await entry('A안')
    repository.entries.delete('plan-a')

    // Act
    await userEvent.click(within(row).getByRole('button', { name: '불러오기' }))

    // Assert
    expect(
      await within(dialog()).findByText(
        '저장한 시나리오를 찾을 수 없다. 다른 곳에서 삭제했을 수 있으므로 목록을 다시 표시했다.',
      ),
    ).toBeVisible()
    await waitFor(async () => expect(await entries()).toHaveLength(1))
    // 초점을 가진 '불러오기' 버튼이 사라지므로 삭제 경로처럼 목록 제목으로 초점을 옮긴다.
    expect(screen.getByRole('heading', { name: '저장한 시나리오' })).toHaveFocus()
  })

  it('삭제를 누르면 확인을 받은 뒤 삭제하고, 목록 제목으로 초점을 옮긴다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository })
    const user = userEvent.setup()
    const row = await entry('A안')

    // Act
    await user.click(within(row).getByRole('button', { name: '삭제' }))

    // Assert
    expect(within(row).getByRole('alert')).toHaveTextContent(
      "'A안' 시나리오를 삭제한다. 삭제하면 되돌릴 수 없다.",
    )
    expect(repository.entries.has('plan-a')).toBe(true)

    // Act
    await user.click(within(row).getByRole('button', { name: '삭제 확인' }))

    // Assert
    expect(await within(dialog()).findByText("'A안' 시나리오를 삭제했다.")).toBeVisible()
    expect(repository.entries.has('plan-a')).toBe(false)
    await waitFor(async () => expect(await entries()).toHaveLength(1))
    expect(screen.getByRole('heading', { name: '저장한 시나리오' })).toHaveFocus()
  })

  it('삭제 확인을 취소하면 삭제하지 않고 삭제 버튼으로 초점을 돌려준다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository })
    const user = userEvent.setup()
    const row = await entry('A안')
    await user.click(within(row).getByRole('button', { name: '삭제' }))

    // Act
    await user.click(within(row).getByRole('button', { name: '취소' }))

    // Assert
    expect(within(row).queryByRole('alert')).toBeNull()
    expect(within(row).getByRole('button', { name: '삭제' })).toHaveFocus()
    expect(repository.entries.has('plan-a')).toBe(true)
  })

  it('닫기 버튼으로 창을 닫는다', async () => {
    // Arrange
    const { onClose } = renderLibrary()

    // Act
    await userEvent.click(within(dialog()).getByRole('button', { name: '닫기' }))

    // Assert
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('ScenarioLibrary 실패 안내', () => {
  /** 항상 같은 오류 코드로 실패하는 유스케이스다. */
  const failing = (code: ApplicationErrorCode) => async (): Promise<Result<never>> =>
    failure(new ApplicationError(code, '실패'))

  it.each<[ApplicationErrorCode, string]>([
    ['STORED_SCENARIO_INVALID', '저장한 시나리오가 손상되어 불러올 수 없다.'],
    ['STORAGE_UNAVAILABLE', '브라우저 저장소를 사용할 수 없어 불러오지 않았다.'],
  ])('불러오지 못하면 사유를 알린다(%s)', async (code, text) => {
    // Arrange
    const repository = twoEntries()
    const { onLoaded } = renderLibrary({
      services: { ...libraryServices(repository), loadScenario: failing(code) },
    })

    // Act
    await userEvent.click(within(await entry('A안')).getByRole('button', { name: '불러오기' }))

    // Assert
    expect(await within(dialog()).findByText(text)).toBeVisible()
    expect(onLoaded).not.toHaveBeenCalled()
  })

  it.each<[ApplicationErrorCode, string]>([
    ['STORAGE_UNAVAILABLE', '브라우저 저장소를 사용할 수 없어 삭제하지 않았다.'],
    ['REFERENCE_DATA_INVALID', '시나리오를 삭제하지 못했다(REFERENCE_DATA_INVALID).'],
  ])('삭제하지 못하면 사유를 알리고 목록을 그대로 둔다(%s)', async (code, text) => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ services: { ...libraryServices(repository), deleteScenario: failing(code) } })
    const user = userEvent.setup()
    const row = await entry('A안')
    await user.click(within(row).getByRole('button', { name: '삭제' }))

    // Act
    await user.click(within(row).getByRole('button', { name: '삭제 확인' }))

    // Assert
    expect(await within(dialog()).findByText(text)).toBeVisible()
    expect(await entries()).toHaveLength(2)
  })

  it('저장이 예상하지 못한 예외로 끝나면 실패를 알리고, 다음 저장을 실행한다', async () => {
    // Arrange: 예를 들어 보안 컨텍스트가 아닌 주소에서 ID를 만들지 못한 경우다.
    const repository = new FakeScenarioRepository()
    const services = libraryServices(repository)
    const saveScenario = vi
      .fn(services.saveScenario)
      .mockRejectedValueOnce(new TypeError('crypto.randomUUID is not a function'))
    renderLibrary({ services: { ...services, saveScenario } })
    const user = userEvent.setup()
    await user.type(nameInput(), '예산 검토안')

    // Act
    await user.click(saveButton())

    // Assert
    expect(
      await within(dialog()).findByText(
        '작업을 완료하지 못했다. 페이지를 새로 고친 뒤 다시 시도한다.',
      ),
    ).toHaveAttribute('role', 'status')

    // Act: 다시 저장
    await user.click(saveButton())

    // Assert
    expect(await within(dialog()).findByText("'예산 검토안' 시나리오를 저장했다.")).toBeVisible()
    expect(repository.entries.size).toBe(1)
  })

  it('불러오기가 예상하지 못한 예외로 끝나면 실패를 알리고 시나리오를 전달하지 않는다', async () => {
    // Arrange
    const repository = twoEntries()
    const { onLoaded } = renderLibrary({
      services: {
        ...libraryServices(repository),
        loadScenario: () => Promise.reject(new Error('예상하지 못한 예외')),
      },
    })

    // Act
    await userEvent.click(within(await entry('A안')).getByRole('button', { name: '불러오기' }))

    // Assert
    expect(
      await within(dialog()).findByText(
        '작업을 완료하지 못했다. 페이지를 새로 고친 뒤 다시 시도한다.',
      ),
    ).toBeVisible()
    expect(onLoaded).not.toHaveBeenCalled()
  })

  it('불러오기가 끝나기 전에 창을 닫으면 불러온 시나리오를 전달하지 않는다', async () => {
    // Arrange
    const repository = twoEntries()
    const services = libraryServices(repository)
    let finish: () => void = () => undefined
    const loadScenario = vi.fn(async (id: string) => {
      await new Promise<void>((resolve) => {
        finish = resolve
      })
      return services.loadScenario(id)
    })
    const { onLoaded, unmount } = renderLibrary({ services: { ...services, loadScenario } })
    await userEvent.click(within(await entry('A안')).getByRole('button', { name: '불러오기' }))

    // Act
    unmount()
    finish()

    // Assert
    await waitFor(() => expect(loadScenario).toHaveBeenCalledOnce())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onLoaded).not.toHaveBeenCalled()
  })

  it('다른 곳에서 이미 삭제한 시나리오를 삭제하면 사유를 알리고 목록을 다시 표시한다', async () => {
    // Arrange
    const repository = twoEntries()
    renderLibrary({ repository })
    const user = userEvent.setup()
    const row = await entry('A안')
    await user.click(within(row).getByRole('button', { name: '삭제' }))
    repository.entries.delete('plan-a')

    // Act
    await user.click(within(row).getByRole('button', { name: '삭제 확인' }))

    // Assert
    expect(
      await within(dialog()).findByText(
        '저장한 시나리오를 찾을 수 없다. 다른 곳에서 삭제했을 수 있으므로 목록을 다시 표시했다.',
      ),
    ).toBeVisible()
    await waitFor(async () => expect(await entries()).toHaveLength(1))
  })

  it('목록을 읽지 못하면 오류 코드와 함께 알린다', async () => {
    // Act
    renderLibrary({
      services: { ...libraryServices(), listScenarios: failing('REFERENCE_DATA_INVALID') },
    })

    // Assert
    expect(
      await within(dialog()).findByText(
        '저장한 시나리오를 표시하지 못했다(REFERENCE_DATA_INVALID).',
      ),
    ).toBeVisible()
  })

  it('목록 유스케이스가 예외를 던지면 불러오는 중 상태에 남지 않고 오류 코드와 새로 고침 안내를 함께 알린다', async () => {
    // Act
    renderLibrary({
      services: { ...libraryServices(), listScenarios: () => Promise.reject(new Error('결함')) },
    })

    // Assert
    expect(
      await within(dialog()).findByText(
        '저장한 시나리오를 표시하지 못했다(UNEXPECTED_ERROR). 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
      ),
    ).toBeVisible()
  })

  it('저장한 뒤 목록을 다시 읽다가 예외가 나면 저장 알림을 유지하고 목록 자리에 새로 고침 안내를 표시한다', async () => {
    // Arrange
    const services = libraryServices()
    let calls = 0
    const listScenarios: ScenarioLibraryServices['listScenarios'] = () => {
      calls += 1
      return calls === 1 ? services.listScenarios() : Promise.reject(new Error('결함'))
    }
    renderLibrary({ services: { ...services, listScenarios } })
    const user = userEvent.setup()
    await within(dialog()).findByText('저장한 시나리오가 없다.')

    // Act
    await user.type(nameInput(), '예산 검토안')
    await user.click(saveButton())

    // Assert
    expect(
      await within(dialog()).findByText(
        '저장한 시나리오를 표시하지 못했다(UNEXPECTED_ERROR). 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
      ),
    ).toBeVisible()
    expect(within(dialog()).getByText("'예산 검토안' 시나리오를 저장했다.")).toBeVisible()
    expect(calls).toBe(2)
  })

  it('저장하지 못하면 오류 코드와 함께 알린다', async () => {
    // Arrange
    renderLibrary({
      services: { ...libraryServices(), saveScenario: failing('REFERENCE_DATA_INVALID') },
    })
    const user = userEvent.setup()

    // Act
    await user.type(nameInput(), '예산 검토안')
    await user.click(saveButton())

    // Assert
    expect(
      await within(dialog()).findByText('시나리오를 저장하지 못했다(REFERENCE_DATA_INVALID).'),
    ).toBeVisible()
  })

  it('이름이 너무 길다는 결과를 받으면 입력 칸에 사유를 연결하고 입력 칸으로 초점을 옮긴다', async () => {
    // Arrange
    const saveScenario = async (): Promise<Result<SavedScenarioResultDto>> =>
      failure(
        new ApplicationError('INVALID_SCENARIO', '이름 오류', [
          { path: 'name', code: 'TOO_LONG', message: '시나리오 이름은 100자 이하여야 한다' },
        ]),
      )
    renderLibrary({ services: { ...libraryServices(), saveScenario } })
    const user = userEvent.setup()
    await user.type(nameInput(), '예산 검토안')

    // Act
    await user.click(saveButton())

    // Assert
    await waitFor(() =>
      expect(nameInput()).toHaveAccessibleDescription('시나리오 이름은 100자 이하로 입력한다.'),
    )
    expect(nameInput()).toHaveFocus()
  })
})
