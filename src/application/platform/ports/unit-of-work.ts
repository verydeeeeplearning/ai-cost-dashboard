import type { AuditLog } from './audit-log'
import type { IdempotencyStore } from './idempotency-store'

/** 업무 변경과 성공 응답의 멱등 기록을 같은 트랜잭션에 묶는 포트다. */
export interface TransactionalPorts {
  readonly idempotency: Pick<IdempotencyStore, 'complete'>
  readonly audit: AuditLog
}

export interface UnitOfWork {
  run<T>(work: (tx: TransactionalPorts) => Promise<T>): Promise<T>
}
