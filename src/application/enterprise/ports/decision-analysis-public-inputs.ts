import type { DecisionAnalysisPublicSource } from '@/domain/enterprise/decision-analysis-model'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { FixedTcaFxReference } from '@/application/tca/ports/fixed-fx-reference'
import type { EnterpriseReadPorts } from './enterprise-unit-of-work'
/** 채택 당시 공개 snapshot 지문을 보존하며 현재 권리는 별도로 다시 검사합니다. */
export interface DecisionAnalysisPublicInputs {
  read(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly period: EnterprisePeriod
      readonly temporalPolicy: 'snapshot_reference'
      readonly priceIds: readonly string[]
      readonly fxId: string | null
      readonly purpose: 'read' | 'process' | 'internal_report'
    },
    tx: EnterpriseReadPorts,
  ): Promise<{
    readonly prices: readonly { readonly id: string; readonly price: PriceRevision }[]
    readonly fx: FixedTcaFxReference | null
    readonly snapshotHash: string
    readonly sources: readonly DecisionAnalysisPublicSource[]
  }>
}
