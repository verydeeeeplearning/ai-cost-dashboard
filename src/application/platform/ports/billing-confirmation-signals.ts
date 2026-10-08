import type { RequestContext } from '../request-context'
import type { BillingDatasetHead, BillingImportRecord, BillingRecordRow } from './billing'

/** 확정 저장소에서 다시 읽은 자료다. caller의 mode·서비스·실현 성과 라벨을 받지 않는다. */
export interface BillingConfirmationChange {
  readonly confirmedImport: BillingImportRecord
  readonly records: readonly BillingRecordRow[]
  readonly heads: readonly BillingDatasetHead[]
  readonly replacedImportIds: readonly string[]
}

/** 구현은 부모 transaction에 묶인 저장소만 사용한다. 실패하면 원천 head와 신호를 함께 rollback한다. */
export interface BillingConfirmationSignals {
  confirmed(context: RequestContext, change: BillingConfirmationChange): Promise<void>
}
