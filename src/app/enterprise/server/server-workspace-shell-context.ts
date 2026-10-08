import { useMemo } from 'react'
import type { EnterpriseShellWorkspaceContext } from '@/application/enterprise/dtos/ui-editing'
import {
  useEnterpriseShellWorkspaceContext,
  type EnterpriseShellBasisController,
} from '@/presentation/enterprise/enterprise-shell'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'

/** 공통 root도 이 projection을 context prop으로 전달할 수 있다. 새로운 business DTO는 만들지 않는다. */
export function workspaceShellContext(
  b: ServerWorkspaceBootstrap,
): EnterpriseShellWorkspaceContext {
  return {
    scope: b.scenario.tca,
    service: b.operatingService.revision,
    period: b.decision.revision.period,
    boundary: b.ledgerDraft.boundary,
    baseline: b.decision.revision,
  }
}
export function useWorkspaceShellContext(
  b: ServerWorkspaceBootstrap,
  basis?: EnterpriseShellBasisController,
  boundary?: EnterpriseShellWorkspaceContext['boundary'],
  period?: EnterpriseShellWorkspaceContext['period'],
  baseline?: EnterpriseShellWorkspaceContext['baseline'],
  ledger?: EnterpriseShellWorkspaceContext['ledger'],
  evaluation?: EnterpriseShellWorkspaceContext['evaluation'],
) {
  const context = useMemo(
    () => ({
      ...workspaceShellContext(b),
      ...(boundary ? { boundary } : {}),
      ...(period ? { period } : {}),
      ...(baseline ? { baseline } : {}),
      ...(ledger ? { ledger } : {}),
      ...(evaluation ? { evaluation } : {}),
    }),
    [b, boundary, period, baseline, ledger, evaluation],
  )
  useEnterpriseShellWorkspaceContext(context, basis)
}
