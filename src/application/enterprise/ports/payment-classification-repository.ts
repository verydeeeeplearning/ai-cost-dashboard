import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PaymentClassificationDocument } from '@/domain/enterprise/payment-classification'
export interface PaymentClassificationRepository {
  getById(scope: EnterpriseScope, id: string): Promise<PaymentClassificationDocument | null>
  list(
    scope: EnterpriseScope,
    input: {
      caseRevisionId: string
      evaluationRunId: string
      evaluationFingerprint: string
      limit: number
    },
  ): Promise<readonly PaymentClassificationDocument[]>
  insert(document: PaymentClassificationDocument): Promise<void>
}
