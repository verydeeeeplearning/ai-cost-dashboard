import 'server-only'
import type { PlatformDatabase } from './repositories/platform-database'
import type { EnterpriseEvidenceCommandDependencies } from '@/application/enterprise/evidence-command'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ByteHasher, Hasher } from '@/application/ports/hasher'
import { ExecuteSourceRun } from '@/application/platform/use-cases/ingestion/execute-source-run'
import { PrepareFixedPublicFx } from '@/application/platform/use-cases/fx/prepare-fixed-public-fx'
import { PreparePublicFxReference } from '@/application/enterprise/use-cases/prepare-public-fx-reference'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  FixedPublicEcbConnector,
  FIXED_PUBLIC_ECB_CONNECTOR,
  fixedPublicEcbPayload,
  DEFAULT_FIXED_PUBLIC_ECB_REVISION,
  type FixedPublicEcbRevisionId,
} from '@/infrastructure/ingestion/fx/fixed-public-ecb-connector'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzleFixedPublicFxUnitOfWork } from './fixed-public-fx-unit-of-work'
import { DrizzleFxRevisionStore } from './repositories/fx-revision-store'
import { contentHash } from '@/application/platform/catalog/content-hash'
import type { SourceConnectorResolver } from '@/application/platform/ports/source-connector'

export interface PublicFixedFxServices {
  readonly source: PreparePublicFxReference
  readonly readNative: () => Promise<{
    revisionId: string
    contentHash: string
    rate: string
    asOf: string
  } | null>
  readonly prepare: (
    c: RequestContext,
    scope: EnterpriseScope,
    key: string,
    referenceRevisionId?: FixedPublicEcbRevisionId,
  ) => ReturnType<PrepareFixedPublicFx['execute']>
}
export async function createPublicFixedFxServices(
  deps: {
    database: PlatformDatabase
    observationUnitOfWork: EnterpriseObservationUnitOfWork
    evidence: EnterpriseEvidenceCommandDependencies
    hasher: Hasher & ByteHasher
    requestNow?: () => Date
  },
  referenceRevisionId: FixedPublicEcbRevisionId = DEFAULT_FIXED_PUBLIC_ECB_REVISION,
): Promise<PublicFixedFxServices> {
  const connector = new FixedPublicEcbConnector(referenceRevisionId),
    page = await connector.fetchPage(null)
  const plan = preparePublishedPublicEconomicSources().find(
    (v) => v.revisionId === referenceRevisionId,
  )
  if (!plan) throw new PlatformError('INTEGRITY_VIOLATION')
  const source = new PreparePublicFxReference({
    evidence: deps.evidence,
    plan,
    body: JSON.parse(new TextDecoder().decode(page.evidence.bytes)),
  })
  const unitOfWork = new DrizzleFixedPublicFxUnitOfWork(deps.database, referenceRevisionId)
  const connectors: SourceConnectorResolver = {
    connectorFor: (s) =>
      s.scope.kind === 'public' && s.connectorType === FIXED_PUBLIC_ECB_CONNECTOR
        ? connector
        : null,
  }
  const clock = { now: () => (deps.requestNow?.() ?? new Date()).toISOString() }
  const fresh = (c: RequestContext): RequestContext => ({
    actor: c.actor,
    requestId: c.requestId,
    now: new Date(clock.now()),
  })
  const executor = new ExecuteSourceRun({
    unitOfWork,
    connectors,
    ids: deps.evidence.ids,
    hasher: deps.hasher,
    clock,
  })
  const hash = await contentHash(fixedPublicEcbPayload(referenceRevisionId), deps.hasher)
  const readNative = async () => {
    const native = await new DrizzleFxRevisionStore(deps.database).findByContent(
      { kind: 'public' },
      'fx:USD:KRW',
      hash,
    )
    return native
      ? { revisionId: native.revisionId, contentHash: hash, rate: native.rate, asOf: native.asOf }
      : null
  }
  return {
    source,
    readNative,
    async prepare(
      c: RequestContext,
      scope: EnterpriseScope,
      key: string,
      requestedRevisionId: FixedPublicEcbRevisionId = referenceRevisionId,
    ) {
      if (requestedRevisionId !== referenceRevisionId)
        return (await createPublicFixedFxServices(deps, requestedRevisionId)).prepare(c, scope, key)
      const actor = await deps.observationUnitOfWork.writeSnapshot((tx) =>
        tx.evidenceAccess.requireEvidenceWrite(c.actor, { scope: 'public' }),
      )
      const service = new PrepareFixedPublicFx({
        unitOfWork,
        connectors,
        ids: deps.evidence.ids,
        executor,
        readNative,
        reference: (current) =>
          deps.observationUnitOfWork.writeSnapshot(async (tx) => {
            await tx.evidenceAccess.requireEvidenceWrite(current.actor, { scope: 'public' })
            return source.prepare(fresh(current), scope, tx)
          }),
      })
      return service.execute({ ...fresh(c), actor }, key)
    },
  }
}
