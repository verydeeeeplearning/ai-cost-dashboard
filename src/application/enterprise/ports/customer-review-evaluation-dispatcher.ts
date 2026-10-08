import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  CustomerReviewEvaluationKind,
  CustomerReviewEvaluationRun,
  CustomerReviewMaterialRevision,
} from '@/domain/enterprise/customer-review-materials'
/** 기존 TC Result3/Economic1 엔진·저장 포트를 같은 tx에서 사용한다. 새 산식이나 fixture 결과 복사는 금지한다. */
export interface CustomerReviewEvaluationDispatcher {
  freeze(
    context: RequestContext,
    request: {
      readonly runId: string
      readonly evaluationKind: CustomerReviewEvaluationKind
      readonly material: CustomerReviewMaterialRevision
    },
  ): Promise<CustomerReviewEvaluationRun>
  /** 같은 tx의 실제 고정 run을 읽고 manifest/hash를 대사한다. 새 process 권한을 소급 요구하지 않는다. */
  readFixed(
    context: RequestContext,
    scope: EnterpriseScope,
    runId: string,
  ): Promise<CustomerReviewEvaluationRun | null>
}
