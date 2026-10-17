import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  PaymentClassificationDocument,
  PaymentClassificationLine,
  summarizePaymentClassification,
} from '@/domain/enterprise/payment-classification'
import type { DecisionPortfolioJson } from './decision-portfolio'
export interface CreatePaymentClassificationInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly parentClassificationId: string | null
  readonly lines: readonly PaymentClassificationLine[]
}
export interface PaymentClassificationListInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly fingerprint: string
}
export type PaymentClassificationSummary = DecisionPortfolioJson<
  ReturnType<typeof summarizePaymentClassification>
>
export type PaymentClassificationCandidate = Pick<
  PaymentClassificationDocument,
  'id' | 'createdAt' | 'payloadHash' | 'syntheticDependency'
> & { readonly lineCount: number; readonly title: string }
export interface PaymentClassificationSelection {
  readonly selected: PaymentClassificationDocument | null
  readonly candidates: readonly PaymentClassificationCandidate[]
}
