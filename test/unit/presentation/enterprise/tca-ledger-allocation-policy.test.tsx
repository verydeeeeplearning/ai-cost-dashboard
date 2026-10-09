import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TcaLedgerEditor } from '@/presentation/enterprise/tca-ledger-editor'
import { tcaServerLedgerDraft } from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import {
  sharedNative,
  nativeScope,
  nativeId,
} from '../../../support/enterprise-ui-native-selections'
const initial = tcaServerLedgerDraft({
  ...nativeScope,
  ledgerId: sharedNative.revision.entityId,
  generation: 1,
  boundary: sharedNative.boundary,
  revision: sharedNative.revision,
})
describe('TC 원장 편집의 배부 정책 선택', () => {
  it('고정 배부 개정 ID를 다음 저장에만 전달하고 비우면 null로 보존한다', async () => {
    const user = userEvent.setup(),
      save = vi.fn()
    function Editor() {
      const [draft, setDraft] = useState(initial)
      return (
        <TcaLedgerEditor
          draft={draft}
          initial={initial}
          busy={false}
          onChange={setDraft}
          onSave={save}
        />
      )
    }
    render(<Editor />)
    await user.click(screen.getByText('비용 포함 분류와 기간 편집'))
    const input = screen.getByLabelText('배부 정책 고정 개정 ID')
    await user.clear(input)
    await user.type(input, nativeId(899))
    await user.click(screen.getByRole('button', { name: '비용 가정 원장 개정 저장' }))
    expect(save).toHaveBeenLastCalledWith({
      ...initial,
      boundary: { ...initial.boundary, allocationPolicyRevisionId: nativeId(899) },
    })
    await user.clear(input)
    await user.click(screen.getByRole('button', { name: '비용 가정 원장 개정 저장' }))
    expect(save).toHaveBeenLastCalledWith({
      ...initial,
      boundary: { ...initial.boundary, allocationPolicyRevisionId: null },
    })
  })
  it('배부 정책의 잘못된 ID는 서버 저장 전에 안내한다', async () => {
    const user = userEvent.setup(),
      save = vi.fn()
    const draft = {
      ...initial,
      boundary: { ...initial.boundary, allocationPolicyRevisionId: 'not-an-id' },
    }
    render(
      <TcaLedgerEditor
        draft={draft}
        initial={initial}
        busy={false}
        onChange={vi.fn()}
        onSave={save}
      />,
    )
    await user.click(screen.getByRole('button', { name: '비용 가정 원장 개정 저장' }))
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('배부 정책')
  })
})
