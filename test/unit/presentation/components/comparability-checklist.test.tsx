import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ComparabilityChecklist } from '@/presentation/components/comparability-checklist'
import { syntheticRelease, syntheticScenario, withWorkload } from '../../../support/application'
import { summaryFixture } from '../../../support/presentation'
import { d } from '../../../support/values'

async function renderChecklist(fixture: Awaited<ReturnType<typeof summaryFixture>>) {
  const { overview, summary } = fixture
  const statement = summary.statements[1]
  if (statement === undefined) throw new Error('결론 항목이 없다')
  render(
    <ComparabilityChecklist
      comparability={summary.comparability}
      statement={statement}
      workloadsWithoutQualityCondition={summary.workloadsWithoutQualityCondition}
      workloads={overview.workloads}
      options={overview.options}
    />,
  )
  return within(screen.getByRole('list', { name: '결론 표시 조건 점검' }))
}

const itemsOf = (list: ReturnType<typeof within>) =>
  list
    .getAllByRole('listitem')
    .map((item: HTMLElement) => [item.getAttribute('data-ok'), item.textContent])

describe('ComparabilityChecklist', () => {
  it('비교 조건과 결론 표시 조건을 항목별로 점검한다', async () => {
    // Act
    const list = await renderChecklist(await summaryFixture())

    // Assert
    expect(itemsOf(list)).toEqual([
      ['true', '일치같은 수요로 계산'],
      ['true', '일치같은 GPU 단가 조건'],
      ['true', '일치같은 비용 포함 범위'],
      ['true', '일치품질 조건 설정 완료'],
      ['true', '일치모든 비용 산정 완료'],
    ])
  })

  it('비용 포함 범위가 다르면 대안과 누락 요소를 표시한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'gpu-rental'
          ? {
              ...option,
              recurringCosts: [{ component: 'personnel', basis: 'per_month', amount: d('10') }],
            }
          : option,
      ),
    })

    // Act
    const list = await renderChecklist(await summaryFixture(syntheticScenario(), release))

    // Assert
    const [, , boundary] = list.getAllByRole('listitem')
    expect(boundary).toHaveAttribute('data-ok', 'false')
    expect(boundary).toHaveTextContent('불일치비용 포함 범위가 다르다')
    expect(boundary).toHaveTextContent('API api-basic: 인력비 미포함')
  })

  it('품질 조건을 설정하지 않은 업무와 미산정 업무를 표시한다', async () => {
    // Act
    const list = await renderChecklist(
      await summaryFixture(
        withWorkload(
          syntheticScenario({
            selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
          }),
          'chat',
          { requiredTier: null },
        ),
      ),
    )

    // Assert
    const items = list.getAllByRole('listitem')
    expect(items[3]).toHaveTextContent('품질 조건을 설정하지 않은 업무: 업무 chat')
    expect(items[4]).toHaveTextContent('비용을 산정하지 못한 업무: 업무 analysis')
  })
})
