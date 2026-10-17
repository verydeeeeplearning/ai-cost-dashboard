import type { RequestContext } from '../../request-context'
import { PlatformError } from '../../platform-errors'
import { authorize } from '@/domain/platform/access/authorize'
import type { FixedPublicFxTransactionalPorts } from '../../ports/fixed-public-fx-source'
import type { UnitOfWork } from '../../ports/unit-of-work'
import type { ExecuteSourceRun } from '../ingestion/execute-source-run'
import { CreateIngestionRun } from '../ingestion/ingestion-runs'
import type { SourceConnectorResolver } from '../../ports/source-connector'
import type { IdGenerator } from '@/application/ports/id-generator'

/** 고정 공개 근거 준비 후 기존 수집 실행의 정상 환율 원장을 소비합니다. */
export class PrepareFixedPublicFx {
  constructor(
    private readonly deps: {
      unitOfWork: UnitOfWork<FixedPublicFxTransactionalPorts>
      connectors: SourceConnectorResolver
      ids: IdGenerator
      executor: ExecuteSourceRun
      reference: (
        c: RequestContext,
      ) => Promise<{ id: string; payloadHash: string; normalizedHash: string }>
      readNative: (
        c: RequestContext,
      ) => Promise<{ revisionId: string; contentHash: string; rate: string; asOf: string } | null>
    },
  ) {}
  async execute(c: RequestContext, key: string) {
    const permission = authorize(c.actor, 'catalog.edit', { kind: 'public' })
    if (!permission.allowed)
      throw new PlatformError(
        permission.reason === 'unauthenticated' ? 'UNAUTHENTICATED' : 'FORBIDDEN',
      )
    const proof = await this.deps.reference(c)
    const source = await this.deps.unitOfWork.run((tx) => tx.fixedPublicFxSource.ensure())
    const create = new CreateIngestionRun({ ...this.deps })
    const run = await create.execute(c, { sourceId: source.id, slot: key, trigger: 'manual' })
    const completed = run.duplicate ? run : await this.deps.executor.execute(c, run.runId)
    if (completed.status !== 'completed')
      throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_PUBLIC_FX_COLLECTION_INCOMPLETE')
    const refreshed = await this.deps.reference(c)
    if (
      refreshed.id !== proof.id ||
      refreshed.payloadHash !== proof.payloadHash ||
      refreshed.normalizedHash !== proof.normalizedHash
    )
      throw new PlatformError('STALE_REVISION')
    const native = await this.deps.readNative(c)
    if (!native) throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      ...native,
      referenceEvidence: refreshed,
      ingestionRunId: run.runId,
      duplicate: run.duplicate,
      scope: 'public' as const,
      actualTransactionRateConfirmed: false as const,
    }
  }
}
