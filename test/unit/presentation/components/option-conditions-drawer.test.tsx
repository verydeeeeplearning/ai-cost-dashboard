import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { OptionOverviewDto } from '@/application/dtos/scenario-overview'
import { OptionConditionsDrawer } from '@/presentation/components/option-conditions-drawer'
import { syntheticRelease, syntheticScenario } from '../../../support/application'
import { mixFixture } from '../../../support/presentation'
import { d } from '../../../support/values'

async function optionOf(optionId: string, release = syntheticRelease()) {
  const { overview } = await mixFixture(syntheticScenario(), release)
  const option = overview.options.find((item) => item.optionId === optionId)
  if (option === undefined) throw new Error(optionId)
  return option
}

function renderDrawer(option: OptionOverviewDto) {
  const onClose = vi.fn()
  render(<OptionConditionsDrawer option={option} onClose={onClose} />)
  return { onClose, dialog: screen.getByRole('dialog', { name: `${option.name} 운영 준비 조건` }) }
}

const rowOf = (dialog: HTMLElement, header: string) =>
  within(dialog).getByRole('row', { name: new RegExp(`^${header}`) })

describe('OptionConditionsDrawer', () => {
  it('필요 인력, 도입 기간, 약정 기간을 값과 원본 위치로 보여주고, 값이 없으면 미확인으로 표시한다', async () => {
    // Arrange
    const option = await optionOf('gpu-rental')

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '필요 인력')).toHaveTextContent('미확인')
    expect(rowOf(dialog, '도입 기간')).toHaveTextContent('미확인')
    expect(rowOf(dialog, '약정 기간')).toHaveTextContent('12개월')
    expect(rowOf(dialog, '약정 기간')).toHaveTextContent('Gpu!R1')
  })

  it('미확인 사유와 약정이 없는 대안을 구분해 표시한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'api-basic'
          ? {
              ...option,
              readiness: {
                staffFte: { note: '워크북에 인원 수가 없다' },
                commitmentMonths: { value: d('0'), sourceRef: 'Price!api-basic' },
              },
            }
          : option,
      ),
    })
    const option = await optionOf('api-basic', release)

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '필요 인력')).toHaveTextContent('워크북에 인원 수가 없다')
    expect(rowOf(dialog, '약정 기간')).toHaveTextContent('약정 없음')
  })

  it('모델 전체 목록, 처리 환경, 비용 포함 범위를 함께 보여준다', async () => {
    // Arrange
    const option = await optionOf('api-basic')

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '모델')).toHaveTextContent('model-api-basic')
    expect(rowOf(dialog, '처리 환경')).toHaveTextContent('공급업체 환경')
    expect(rowOf(dialog, '비용 포함 범위')).toHaveTextContent('인력비')
  })

  it('닫기 버튼이나 Escape 키로 닫는다', async () => {
    // Arrange
    const option = await optionOf('gpu-rental')
    const { onClose, dialog } = renderDrawer(option)

    // Act
    await userEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    await userEvent.keyboard('{Escape}')

    // Assert
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
