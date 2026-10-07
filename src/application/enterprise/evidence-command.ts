import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceHead } from './dtos/evidence'
import type {
  EnterpriseEvidenceUnitOfWork,
  EnterpriseEvidenceWriteContext,
} from './ports/evidence-unit-of-work'
export interface EnterpriseEvidenceCommandDependencies {
  readonly uow: EnterpriseEvidenceUnitOfWork
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly hasher: Hasher
}
export function assertEvidenceHead(head: EnterpriseEvidenceHead): void {
  if (
    !Number.isSafeInteger(head.generation) ||
    head.generation < 0 ||
    (head.generation === 0) !== (head.revisionId === null)
  )
    throw new PlatformError('VALIDATION_FAILED')
  if (head.revisionId !== null) assertEnterpriseUuid(head.revisionId, 'expected.revisionId')
}
export function evidenceCommand<T>(
  deps: EnterpriseEvidenceCommandDependencies,
  tx: EnterpriseEvidenceWriteContext | undefined,
  work: (tx: EnterpriseEvidenceWriteContext) => Promise<T>,
): Promise<T> {
  return tx === undefined ? deps.uow.run(work) : work(tx)
}
