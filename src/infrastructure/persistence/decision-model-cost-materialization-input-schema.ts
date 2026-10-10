import { z } from 'zod'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import type { MaterializeDecisionModelCostsInput } from '@/application/enterprise/dtos/materialized-decision-model-costs'
import {
  enterpriseScopeSchema,
  enterpriseUuidSchema,
  enterpriseEvidenceRefSchema,
} from './enterprise-context-schema'

/** 임의 금액·단가·원천 URL을 받지 않고 검토한 고정 ID와 분류 가정만 받습니다. */
export const decisionModelCostMaterializationInputSchema = z.strictObject({
  scope: enterpriseScopeSchema,
  caseId: enterpriseUuidSchema,
  evaluationRunId: enterpriseUuidSchema,
  modelSourceManifestHash: z.string().regex(/^[a-f0-9]{64}$/),
  expectedProjectionHash: z.string().regex(/^[a-f0-9]{64}$/),
  projectionSelection: z.strictObject({
    recognitionBasis: z.literal('period_cost'),
    fixedCostClassifications: z
      .array(
        z.strictObject({
          alternativeRevisionId: enterpriseUuidSchema,
          categoryId: z.enum(TCA_CATEGORIES),
          policyVersion: z.string().min(1).max(200),
          reason: z.string().min(1).max(2000),
          evidence: enterpriseEvidenceRefSchema,
        }),
      )
      .max(16),
  }),
}) satisfies z.ZodType<MaterializeDecisionModelCostsInput>
