import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type {
  ReferenceVersionChangeDto,
  ReferenceVersionsDto,
} from '@/application/dtos/reference-versions'
import { ApplicationError, failure, success, type Result } from '@/application/errors'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import {
  ContextBar,
  type ContextBarServices,
  type ReferenceVersionServices,
} from '@/presentation/components/context-bar'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../support/application'

const VERSIONS: ReferenceVersionsDto = {
  defaultReleaseId: 'synthetic-release',
  versions: [
    {
      releaseId: 'synthetic-release',
      title: '합성 기준정보',
      priceAsOf: '2026-06',
      withdrawn: false,
      replacementReleaseId: null,
    },
    {
      releaseId: 'release-2',
      title: '9월 가격',
      priceAsOf: '2026-09-30',
      withdrawn: false,
      replacementReleaseId: null,
    },
  ],
}

const kept = (scenario: ScenarioInput, releaseId: string): ReferenceVersionChangeDto => ({
  kind: 'kept',
  scenario: { ...scenario, releaseId },
  contractCleared: false,
  issues: [],
})

function barServices(versions: Partial<ReferenceVersionServices> = {}): ContextBarServices {
  const calculate = new CalculateScenario({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  })
  return {
    calculateScenario: (input) => calculate.execute(input),
    exportCsv: async () => failure(new ApplicationError('RELEASE_NOT_FOUND', '사용하지 않는다.')),
    switchWorkloadSet: async (input) => success(input),
    referenceVersions: {
      listVersions: async () => success(VERSIONS),
      changeVersion: async (input, releaseId) => success(kept(input, releaseId)),
      ...versions,
    },
  }
}

function renderBar(
  options: {
    readonly scenario?: ScenarioInput
    readonly versions?: Partial<ReferenceVersionServices>
    readonly unsavedChanges?: boolean
    readonly contractAccess?: 'signed_in' | 'signed_out'
  } = {},
) {
  const onScenarioChange = vi.fn()
  render(
    <ContextBar
      state={{ status: 'ready', scenario: options.scenario ?? syntheticScenario() }}
      services={barServices(options.versions)}
      buildShareUrl={() => 'https://example.test/?s=shared'}
      download={() => undefined}
      onScenarioChange={onScenarioChange}
      {...(options.unsavedChanges === undefined ? {} : { unsavedChanges: options.unsavedChanges })}
      {...(options.contractAccess === undefined ? {} : { contractAccess: options.contractAccess })}
    />,
  )
  return { onScenarioChange }
}

const versionSelect = () => screen.getByRole('combobox', { name: '기준정보' })
const status = async () => {
  await waitFor(() => expect(document.querySelector('[data-version-status]')).not.toBeNull())
  return document.querySelector('[data-version-status]')!
}

describe('기준정보 버전 선택(3-3)', () => {
  it('새 견적의 기본 버전이 바뀌어도 시나리오의 버전 ID를 그대로 유지하고 새 버전이 있다고 알린다', async () => {
    // Arrange
    const changeVersion = vi.fn()
    const { onScenarioChange } = renderBar({
      versions: {
        listVersions: async () => success({ ...VERSIONS, defaultReleaseId: 'release-2' }),
        changeVersion,
      },
    })

    // Assert
    expect((await status()).getAttribute('data-version-status')).toBe('newer')
    expect((await status()).textContent).toBe('새 가격 버전 있음')
    expect(versionSelect()).toHaveValue('synthetic-release')
    expect(changeVersion).not.toHaveBeenCalled()
    expect(onScenarioChange).not.toHaveBeenCalled()
  })

  it('저장하지 않은 입력이 없고 같은 항목이 있으면 확인 없이 버전만 바꾼다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onScenarioChange } = renderBar()
    await status()

    // Act
    await user.selectOptions(versionSelect(), 'release-2')

    // Assert
    await waitFor(() =>
      expect(onScenarioChange).toHaveBeenCalledWith({
        ...syntheticScenario(),
        releaseId: 'release-2',
      }),
    )
  })

  it('저장하지 않은 입력이 있으면 확인을 요청하고, 취소하면 시나리오를 바꾸지 않는다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onScenarioChange } = renderBar({ unsavedChanges: true })
    await status()

    // Act
    await user.selectOptions(versionSelect(), 'release-2')
    const confirm = await screen.findByRole('group', { name: '기준정보 버전 변경 확인' })
    expect(confirm).toHaveTextContent('저장하지 않은 입력이 있다')
    await user.click(within(confirm).getByRole('button', { name: '취소' }))

    // Assert
    expect(onScenarioChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('group', { name: '기준정보 버전 변경 확인' })).toBeNull()
    expect(versionSelect()).toHaveValue('synthetic-release')
  })

  it('저장하지 않은 입력이 있어도 확인하면 버전을 바꾼다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onScenarioChange } = renderBar({ unsavedChanges: true })
    await status()

    // Act
    await user.selectOptions(versionSelect(), 'release-2')
    const confirm = await screen.findByRole('group', { name: '기준정보 버전 변경 확인' })
    await user.click(within(confirm).getByRole('button', { name: '버전 바꾸기' }))

    // Assert
    expect(onScenarioChange).toHaveBeenCalledWith({
      ...syntheticScenario(),
      releaseId: 'release-2',
    })
  })

  it('새 버전에 없는 항목이 있으면 기본값으로 바꾸기 전에 항목 수를 알리고 확인을 요청한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const reset = syntheticScenario({ releaseId: 'release-2', workloadSetId: 'other-set' })
    const { onScenarioChange } = renderBar({
      versions: {
        changeVersion: async () =>
          success({
            kind: 'reset_required',
            scenario: reset,
            contractCleared: false,
            issues: ['workloadSetId', 'selection.chat'],
          }),
      },
    })
    await status()

    // Act
    await user.selectOptions(versionSelect(), 'release-2')
    const confirm = await screen.findByRole('group', { name: '기준정보 버전 변경 확인' })

    // Assert
    expect(confirm).toHaveTextContent('새 버전에 없는 항목 2개가 있다')
    expect(onScenarioChange).not.toHaveBeenCalled()
    await user.click(within(confirm).getByRole('button', { name: '버전 바꾸기' }))
    expect(onScenarioChange).toHaveBeenCalledWith(reset)
  })

  it('철회된 버전은 철회 상태와 대체 버전을 알리고, 현재 버전으로 계속 계산한다', async () => {
    // Arrange
    renderBar({
      versions: {
        listVersions: async () =>
          success({
            defaultReleaseId: 'release-2',
            versions: [
              { ...VERSIONS.versions[0]!, withdrawn: true, replacementReleaseId: 'release-2' },
              VERSIONS.versions[1]!,
            ],
          }),
      },
    })

    // Assert
    const tag = await status()
    expect(tag.getAttribute('data-version-status')).toBe('withdrawn')
    expect(tag.textContent).toBe('철회된 버전')
    expect(versionSelect()).toHaveAccessibleDescription(/대체 버전은 9월 가격이다/)
    expect(versionSelect()).toHaveValue('synthetic-release')
  })

  it('버전 목록을 불러오지 못하면 현재 버전을 유지하고 조회 실패를 알린다', async () => {
    // Arrange
    renderBar({
      versions: {
        listVersions: async (): Promise<Result<ReferenceVersionsDto>> =>
          failure(new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '조회 장애')),
      },
    })

    // Assert
    const tag = await status()
    expect(tag.getAttribute('data-version-status')).toBe('unavailable')
    expect(versionSelect()).toBeDisabled()
    expect(versionSelect()).toHaveValue('synthetic-release')
    expect(versionSelect()).toHaveAccessibleDescription(/현재 버전의 자료로 계속 계산한다/)
  })

  it('버전 자료를 불러오지 못하면 시나리오를 바꾸지 않고 오류 코드를 알린다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onScenarioChange } = renderBar({
      versions: {
        changeVersion: async () =>
          failure(new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '조회 장애')),
      },
    })
    await status()

    // Act
    await user.selectOptions(versionSelect(), 'release-2')

    // Assert
    expect(await screen.findByRole('status', { name: '작업 상태' })).toHaveTextContent(
      '기준정보 버전을 바꾸지 못했다(REFERENCE_DATA_UNAVAILABLE).',
    )
    expect(onScenarioChange).not.toHaveBeenCalled()
  })

  it('계약 가격을 사용하는 시나리오는 로그아웃 상태에서 로그인이 필요하다고 알린다', async () => {
    // Arrange
    const scenario = syntheticScenario({
      schemaVersion: 5,
      releaseId: 'contract-release',
      references: {
        publicReleaseId: 'synthetic-release',
        contractReleaseId: 'contract-release',
        contractPolicy: 'contract_then_public',
        valuationDate: '2026-09-30',
        exchangeRateRevisionId: null,
        throughputSelections: [],
      },
    })

    // Act
    renderBar({ scenario, contractAccess: 'signed_out' })

    // Assert
    const tag = await status()
    expect(tag.getAttribute('data-version-status')).toBe('contract_signed_out')
    expect(versionSelect()).toHaveAccessibleDescription(
      /계약 가격은 로그인한 조직 구성원만 사용할 수 있다/,
    )
    expect(versionSelect()).toHaveValue('contract-release')
  })
})
