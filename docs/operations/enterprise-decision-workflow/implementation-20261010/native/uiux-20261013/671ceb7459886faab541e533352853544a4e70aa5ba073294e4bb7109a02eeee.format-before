'use client'
import type { DemoWorkspaceFeedback } from '@/application/enterprise/dtos/demo-workspace'
import { ScreenAction, ScreenNotice } from './screen-primitives'
export function WorkspaceFeedback({ store }: { readonly store: DemoWorkspaceFeedback }) {
  return (
    <div aria-live="polite" aria-busy={store.loading || store.saving}>
      {store.loading && (
        <ScreenNotice title="기록 조회 중">현재 결과는 조회 완료 뒤 확인합니다.</ScreenNotice>
      )}
      {store.saving && (
        <ScreenNotice title="기록 저장 중">반복 클릭은 추가 개정을 만들지 않습니다.</ScreenNotice>
      )}
      {store.error && (
        <div role="alert">
          <ScreenNotice title="기록을 확인해 주세요" warning>
            {store.error}
          </ScreenNotice>
          <ScreenAction
            unavailable={store.loading || store.saving}
            unavailableReason={
              store?.saving
                ? '브라우저 자료를 저장하고 있습니다.'
                : '브라우저 저장 자료를 조회하고 있습니다.'
            }
            onClick={() => void store.reload()}
          >
            최신 기록 다시 조회 · 입력 유지
          </ScreenAction>
        </div>
      )}
      {store.message && <p role="status">{store.message}</p>}
    </div>
  )
}
