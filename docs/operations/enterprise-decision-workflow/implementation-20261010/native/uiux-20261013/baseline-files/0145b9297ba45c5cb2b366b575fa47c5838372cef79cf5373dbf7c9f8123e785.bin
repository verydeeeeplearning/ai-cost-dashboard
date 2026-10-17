'use client'
import { ServerTcaLineagePanel, type ServerTcaLineagePanelProps } from './server-tca-lineage-panel'

/** 부모 쓰기/조회가 시작되면 leaf를 해제해 진행 중 read/export를 취소한다. */
export function ServerTcaLineageMount({
  parentBusy,
  ...props
}: ServerTcaLineagePanelProps & { readonly parentBusy: boolean }) {
  return parentBusy ? (
    <p role="status">서버 요청 완료 후 현재 권한으로 고정 TC 근거를 조회합니다.</p>
  ) : (
    <ServerTcaLineagePanel {...props} />
  )
}
