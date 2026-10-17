import { z } from 'zod'
import { DECISION_LABOR_PHASES } from '@/domain/enterprise/decision-labor-phase'
import {
  enterpriseScopeSchema as scope,
  enterprisePeriodSchema as period,
  enterpriseUuidSchema as uuid,
} from './enterprise-context-schema'
export const decisionRolePhaseBindingSchema = z.strictObject({
  ...scope.shape,
  serviceId: uuid,
  period,
  operatingRevisionId: uuid,
  operatingHash: z.string().regex(/^[a-f0-9]{64}$/),
  phases: z
    .array(
      z.strictObject({ phase: z.enum(DECISION_LABOR_PHASES), roleId: z.string().min(1).max(200) }),
    )
    .min(1)
    .max(4),
  syntheticDependency: z.literal(true),
  sourcePin: z.strictObject({ id: uuid, payloadHash: z.string().regex(/^[a-f0-9]{64}$/) }),
})
