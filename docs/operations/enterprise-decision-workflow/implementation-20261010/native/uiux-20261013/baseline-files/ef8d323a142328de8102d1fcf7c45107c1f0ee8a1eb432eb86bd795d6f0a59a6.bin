import { ServerWorkspaceClient } from '../../../server-workspace-client'
import {
  serverScreenNames,
  type ServerScreenId,
} from '@/app/enterprise/server/server-workspace-types'
export default async function Page({ params }: { params: Promise<{ screenId: string }> }) {
  const { screenId } = await params
  if (!Object.hasOwn(serverScreenNames, screenId)) return <p>등록하지 않은 서버 화면입니다.</p>
  return <ServerWorkspaceClient screenId={screenId as ServerScreenId} />
}
