'use client'
import { useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PortfolioServerEvaluation } from '@/application/enterprise/dtos/ui-editing'
import type { PresentationTarget } from '@/application/enterprise/dtos/presentation-cases'
import {
  EnterpriseInvestmentApiClient,
  type InvestmentServerView,
} from '@/infrastructure/api-client/enterprise-investment-api-client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { PresentationInvestmentEditor } from './investment-editor'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
} from '../server/server-workspace-session'

const api = new EnterpriseInvestmentApiClient(serverWorkspaceApi)
export function PresentationInvestmentLoader({
  scope,
  target,
  serviceRevisionId,
  fixedEvaluation,
  projectId,
}: {
  readonly scope: EnterpriseScope
  readonly target: PresentationTarget
  readonly serviceRevisionId: string
  readonly fixedEvaluation?: PortfolioServerEvaluation
  readonly projectId?: string
}) {
  const [view, setView] = useState<InvestmentServerView | null>(null)
  const command = useServerCommand(() => setView(null))
  useServerInitialLoad(async (signal) => {
    if (target.kind !== 'portfolio') throw new Error('투자 조합 참조가 필요합니다.')
    const value = await api.read(scope, 'portfolio', target.entityId, undefined, signal)
    signal.throwIfAborted()
    setView(value)
  }, command.run)
  return (
    <>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      {view ? (
        <PresentationInvestmentEditor
          scope={scope}
          initial={view}
          serviceRevisionId={serviceRevisionId}
          fixedEvaluation={fixedEvaluation}
          projectId={projectId}
        />
      ) : (
        <p role="status">투자 조합의 현재 개정을 확인하고 있습니다…</p>
      )}
    </>
  )
}
