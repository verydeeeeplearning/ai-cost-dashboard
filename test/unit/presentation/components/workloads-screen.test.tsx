import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { WorkloadsScreen } from '@/presentation/components/workloads-screen'
import {
  createDecisionDraft,
  draftForWorkloadSet,
  type DecisionDraft,
} from '@/application/scenario/decision-draft'
import { ReadDecisionWorkloads } from '@/application/use-cases/read-decision-workloads'
import { SetDecisionBaseline } from '@/application/use-cases/set-decision-baseline'
import {
  FakeReferenceDataRepository,
  syntheticRelease,
  twoSetRepository,
  TASK_SET,
  syntheticScenario,
  FakeHasher,
} from '../../../support/application'

const release = syntheticRelease()
const reader = new ReadDecisionWorkloads({
  referenceData: new FakeReferenceDataRepository(release),
})
function Harness({
  initial = draftForWorkloadSet(createDecisionDraft(release.releaseId), release),
  change = vi.fn(),
}: {
  initial?: DecisionDraft
  change?: (draft: DecisionDraft) => void
}) {
  const [draft, setDraft] = useState(initial)
  return (
    <WorkloadsScreen
      draft={draft}
      services={{ read: (draft) => reader.execute(draft) }}
      onChange={(next) => {
        setDraft(next)
        change(next)
      }}
    />
  )
}
describe('업무·조건의 빈 초안 입력', () => {
  it('모든 선택이 있어도 기준은 자동 생성하지 않고 확인을 취소하면 초안을 보존한다', async () => {
    const input = syntheticScenario(),
      onReady = vi.fn()
    const initial: DecisionDraft = {
      ...createDecisionDraft(release.releaseId),
      workloadSetId: input.workloadSetId,
      pricingCondition: input.pricingCondition,
      periods: input.periods,
      selection: input.selection,
      workloads: input.workloads.map((row) => ({
        ...row,
        demand: Object.fromEntries(
          Object.entries(
            release.workloads.find((template) => template.id === row.workloadId)!.demandProfile,
          ).map(([key, value]) => [key, value.value.toString()]),
        ),
      })),
    }
    const setBaseline = vi.fn((draft: DecisionDraft) =>
      new SetDecisionBaseline({
        referenceData: new FakeReferenceDataRepository(release),
        hasher: new FakeHasher(),
      }).execute(draft),
    )
    render(
      <WorkloadsScreen
        draft={initial}
        services={{ read: (draft) => reader.execute(draft), setBaseline }}
        onChange={vi.fn()}
        onReady={onReady}
      />,
    )
    const button = await screen.findByRole('button', { name: '최초 기준 조합 설정' })
    await waitFor(() => expect(button).toBeEnabled())
    expect(setBaseline).not.toHaveBeenCalled()
    fireEvent.click(button)
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(setBaseline).not.toHaveBeenCalled()
    expect(initial.baselineSelection).toBeNull()
    fireEvent.click(button)
    fireEvent.click(screen.getByRole('button', { name: '현재 선택을 기준으로 설정' }))
    await waitFor(() => expect(onReady).toHaveBeenCalledOnce())
    expect(onReady.mock.calls[0]![0].baselineSelection).toEqual(input.selection)
    expect(initial.baselineSelection).toBeNull()
  })
  it('선택한 업무 수요가 준비되면 기준 조합 없이 후보 링크를 제공하고 응답 목표 오류가 생기면 닫는다', async () => {
    const input = syntheticScenario()
    const initial: DecisionDraft = {
      ...createDecisionDraft(release.releaseId),
      workloadSetId: input.workloadSetId,
      periods: input.periods,
      workloads: input.workloads.map((row) => ({
        ...row,
        demand: Object.fromEntries(
          Object.entries(
            release.workloads.find((template) => template.id === row.workloadId)!.demandProfile,
          ).map(([key, value]) => [key, value.value.toString()]),
        ),
      })),
    }
    render(<Harness initial={initial} />)
    expect(await screen.findByRole('link', { name: '조건으로 후보 비교' })).toHaveAttribute(
      'href',
      expect.stringContaining('/models?mp='),
    )
    fireEvent.change(screen.getByLabelText('업무 chat 응답 출력 토큰'), {
      target: { value: '500' },
    })
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: '조건으로 후보 비교' })).not.toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: '필수 입력 확인' }))
    await waitFor(() =>
      expect(screen.getByLabelText('업무 chat 응답 완료 시간(초)')).toHaveAttribute(
        'aria-invalid',
        'true',
      ),
    )
    fireEvent.change(screen.getByLabelText('업무 chat 응답 완료 시간(초)'), {
      target: { value: '10' },
    })
    expect(await screen.findByRole('link', { name: '조건으로 후보 비교' })).toBeVisible()
    expect(screen.getByText('응답 속도 50 토큰/초')).toBeVisible()
  })
  it('필수 입력 확인은 첫 오류로 초점을 옮기고 견적 방식 변경을 취소하면 기존 입력을 유지한다', async () => {
    const read = new ReadDecisionWorkloads({ referenceData: twoSetRepository() }),
      change = vi.fn()
    function ModeHarness() {
      const [draft, setDraft] = useState(
        draftForWorkloadSet(createDecisionDraft(release.releaseId), release),
      )
      return (
        <WorkloadsScreen
          draft={draft}
          services={{ read: (value) => read.execute(value) }}
          onChange={(value) => {
            setDraft(value)
            change(value)
          }}
        />
      )
    }
    render(<ModeHarness />)
    const employees = await screen.findByLabelText('1년차 직원 수')
    fireEvent.click(screen.getByRole('button', { name: '필수 입력 확인' }))
    await waitFor(() => expect(employees).toHaveFocus())
    fireEvent.change(employees, { target: { value: '99' } })
    const count = change.mock.calls.length
    fireEvent.change(screen.getByLabelText('견적 방식'), { target: { value: TASK_SET.id } })
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(employees).toHaveValue('99')
    expect(change).toHaveBeenCalledTimes(count)
  })
  it('참고 숫자를 입력 칸에 채우지 않고 선택한 필드만 명시적으로 적용한다', async () => {
    const change = vi.fn()
    render(<Harness change={change} />)
    const field = await screen.findByLabelText('업무 chat 요청당 입력 토큰')
    expect(field).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: '업무 chat 요청당 입력 토큰 참고값 적용' }))
    await waitFor(() =>
      expect(field).toHaveValue(
        release.workloads[0]!.demandProfile.inputTokensPerRequest.value.toString(),
      ),
    )
    const draft = change.mock.calls.at(-1)![0] as DecisionDraft
    expect(draft.workloads[0]?.demand?.outputTokensPerRequest).toBe('')
    fireEvent.change(field, { target: { value: '' } })
    expect(field).toHaveValue('')
    expect(change.mock.calls.at(-1)![0].workloads[0].demand.inputTokensPerRequest).toBe('')
  })
  it('백분율·유효한 0·응답 목표 한쪽 누락을 유지하며 보기 전환은 초안을 바꾸지 않는다', async () => {
    const change = vi.fn()
    render(<Harness change={change} />)
    const rate = await screen.findByLabelText('업무 chat 1년차 참여율(%)')
    fireEvent.change(rate, { target: { value: '25' } })
    expect(change.mock.calls.at(-1)![0].workloads[0].participationRates.Y1).toBe('0.25')
    const requests = screen.getByLabelText('업무 chat 1인당 일 요청 수')
    fireEvent.change(requests, { target: { value: '0' } })
    expect(change.mock.calls.at(-1)![0].workloads[0].demand.requestsPerUserPerDay).toBe('0')
    fireEvent.change(screen.getByLabelText('업무 chat 응답 출력 토큰'), {
      target: { value: '500' },
    })
    expect(change.mock.calls.at(-1)![0].workloads[0].responseTarget).toEqual({
      outputTokens: '500',
      completionSeconds: '',
    })
    const count = change.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: '표 보기' }))
    expect(screen.getByLabelText('업무 chat 1인당 일 요청 수')).toHaveValue('0')
    expect(change).toHaveBeenCalledTimes(count)
  })
  it('견적 방식 선택과 업무 입력 표를 하나의 업무 입력 영역에 둔다', async () => {
    // Arrange
    render(<Harness />)

    // Act
    const area = await screen.findByTestId('workload-table')

    // Assert
    expect(within(area).getByRole('combobox', { name: '견적 방식' })).toBeInTheDocument()
  })
})
