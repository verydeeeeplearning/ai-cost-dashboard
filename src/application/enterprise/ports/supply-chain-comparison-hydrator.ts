import type { RequestContext } from '@/application/platform/request-context'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type { EnterpriseReadPorts } from './enterprise-unit-of-work'
import type { SupplyChainComparisonInput } from '../supply-chain-comparison'

/** 원값은 등록된 서버 자료만 사용합니다. HTTP 본문에는 이 포트를 노출하지 않습니다. */
export interface SupplyChainComparisonHydrator {
  prepare(
    context: RequestContext,
    baseInput: SupplyChainComparisonInput,
    tx: EnterpriseReadPorts,
    selection: { readonly scenarioIds: readonly string[] },
  ): Promise<SupplyChainComparisonInput>
  requireAccess(
    context: RequestContext,
    fixed: DecisionSupplyChainDraftInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<void>
}
