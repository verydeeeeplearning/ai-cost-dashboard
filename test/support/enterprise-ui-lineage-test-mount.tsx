'use client'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import { ServerTcaLineagePanel } from '@/app/enterprise/server/server-tca-lineage-panel'
import { serverWorkspaceApi } from '@/app/enterprise/server/server-workspace-session'
/** UX07 leaf만 실제 브라우저에 조립하는 시험 대체다. canonical root 연결로 확대하지 않는다. */
export function ServerLedgerTcaPanel({
  bootstrap,
}: {
  readonly bootstrap: ServerWorkspaceBootstrap
}) {
  return <ServerTcaLineagePanel scope={bootstrap.scenario.tca} api={serverWorkspaceApi} />
}
