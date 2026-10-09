import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { emptyBillingCounterfactualDraft } from '@/application/enterprise/dtos/demo-billing-counterfactual'
import { BillingCounterfactualEditor } from '@/presentation/enterprise/billing-counterfactual-editor'
function Harness({ busy = false }: { busy?: boolean }) {
  const [draft, setDraft] = useState(emptyBillingCounterfactualDraft())
  return <BillingCounterfactualEditor draft={draft} onChange={setDraft} busy={busy} />
}
describe('반사실 선택 폼', () => {
  it('선택하지 않으면 기존 매핑을 유지하고 재현·7단계 금액을 자동 생성하지 않는다', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.getByLabelText('고정 TC 반사실 연결')).not.toBeChecked()
    expect(screen.queryByLabelText('재현 고정 TC 실행 ID')).not.toBeInTheDocument()
    await user.click(screen.getByLabelText('고정 TC 반사실 연결'))
    expect(screen.getByLabelText('재현 고정 TC 실행 ID')).toHaveValue('')
    expect(screen.getAllByLabelText(/단계 고정 TC 실행 ID$/)).toHaveLength(7)
    expect(screen.getByRole('alert')).toHaveTextContent('재현')
    expect(screen.getByText(/미선택 단계는 미산정/)).toBeInTheDocument()
    await user.type(
      screen.getByLabelText('재현 고정 TC 실행 ID'),
      '00000000-0000-4000-8000-000000000711',
    )
    await user.click(screen.getByLabelText('고정 TC 반사실 연결'))
    await user.click(screen.getByLabelText('고정 TC 반사실 연결'))
    expect(screen.getByLabelText('재현 고정 TC 실행 ID')).toHaveValue(
      '00000000-0000-4000-8000-000000000711',
    )
  })
  it('처리 중인 명령에서는 선택을 변경하지 않는다', () => {
    render(<Harness busy />)
    expect(screen.getByLabelText('고정 TC 반사실 연결')).toBeDisabled()
  })
})
