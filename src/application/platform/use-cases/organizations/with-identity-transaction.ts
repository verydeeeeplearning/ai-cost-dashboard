import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'

/** HTTP 멱등 명령이 연 트랜잭션이 있으면, 업무 변경과 감사 기록을 같은 포트에서 실행한다. */
export function withIdentityTransaction<T, TPorts extends IdentityTransactionalPorts>(
  unitOfWork: UnitOfWork<TPorts>,
  transaction: TPorts | null | undefined,
  work: (tx: TPorts) => Promise<T>,
): Promise<T> {
  return transaction === null || transaction === undefined
    ? unitOfWork.run(work)
    : work(transaction)
}
