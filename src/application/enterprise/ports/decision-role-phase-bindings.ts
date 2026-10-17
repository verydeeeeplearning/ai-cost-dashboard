import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { FixedDecisionRolePhaseBinding } from '../dtos/decision-role-phase-binding'
export interface DecisionRolePhaseBindingReader {
  read(
    context: RequestContext,
    scope: EnterpriseScope,
    input: {
      readonly serviceId: string
      readonly period: EnterprisePeriod
      readonly operatingRevisionId: string
      readonly operatingHash: string
    },
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<FixedDecisionRolePhaseBinding | null>
}
