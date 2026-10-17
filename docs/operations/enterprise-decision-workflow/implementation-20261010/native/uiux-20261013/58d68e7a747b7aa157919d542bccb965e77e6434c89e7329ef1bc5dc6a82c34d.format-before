'use client'
import { ScreenAction, ScreenNotice } from '@/presentation/enterprise/screen-primitives'
import { usePortfolioDemoState } from './demo-state'
export function DemoStorageFeedback() {
  const store = usePortfolioDemoState()
  return (
    <>
      {store.loading && <p role="status">이 브라우저의 기록을 불러오는 중입니다.</p>}
      {!store.storageConnected && !store.loading && (
        <ScreenNotice title="브라우저 저장 기능 미연결">
          이 환경에서는 저장·잠금·해시 기능을 사용할 수 없습니다. 화면 미리보기는 유지합니다.
        </ScreenNotice>
      )}
      {store.error && (
        <section aria-label="브라우저 저장 오류">
          <p role="alert">{store.error.message}</p>
          <ScreenAction onClick={() => void store.reload()}>
            최신 브라우저 기록 다시 조회
          </ScreenAction>
          {store.error.code === 'CORRUPT_FORMAT' && (
            <ScreenAction
              onClick={() => void store.recover()}
              unavailable={!store.storageConnected || store.saving}
              unavailableReason={
                store?.saving
                  ? '브라우저 자료를 저장하고 있습니다.'
                  : '브라우저 저장 기능이 연결되지 않았습니다.'
              }
            >
              오류 자료 보관 후 새 브라우저 기록 시작
            </ScreenAction>
          )}
        </section>
      )}
      {store.message && <p role="status">{store.message}</p>}
    </>
  )
}
