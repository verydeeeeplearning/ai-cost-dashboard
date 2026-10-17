import type { Hasher } from '@/application/ports/hasher'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import { authorize } from '@/domain/platform/access/authorize'
import { pipelineRightsAllowed } from '@/domain/reference-data/pipeline-policy'
import { Decimal } from '@/domain/value-objects/decimal'
import type { InitialFxReviewDto } from '@/application/dtos/reference-pipeline'

export class ReviewInitialFxRun {
  constructor(
    private readonly deps: {
      readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
      readonly hasher: Hasher
    },
  ) {}
  async digest(runId: string): Promise<string> {
    return this.deps.unitOfWork.run(async (tx) =>
      contentHash(
        {
          candidates: (await tx.ingestion.listCandidates(runId))
            .map((row) => [row.id, row.contentHash])
            .sort(),
          evidence: (await tx.ingestion.listEvidence(runId))
            .map((row) => [row.id, row.rawHash])
            .sort(),
        },
        this.deps.hasher,
      ),
    )
  }
  async preview(context: RequestContext, runId: string): Promise<InitialFxReviewDto> {
    if (
      context.actor.kind !== 'user' ||
      !authorize(context.actor, 'catalog.publish', { kind: 'public' }).allowed
    )
      throw new PlatformError('FORBIDDEN')
    return this.deps.unitOfWork.run(async (tx) => {
      const run = await tx.ingestion.findRun(runId),
        state = await tx.pipeline!.find(runId)
      if (
        !run ||
        run.scope.kind !== 'public' ||
        state?.reason !== 'INITIAL_FX_REVIEW_REQUIRED' ||
        state.status !== 'held'
      )
        throw new PlatformError('NOT_FOUND')
      const candidates = await tx.ingestion.listCandidates(runId),
        evidence = await tx.ingestion.listEvidence(runId)
      const source = await tx.ingestion.findSource(run.sourceId),
        policy = source ? await tx.pipeline!.policy(source.connectorType) : null
      return {
        digest: await contentHash(
          {
            candidates: candidates.map((row) => [row.id, row.contentHash]).sort(),
            evidence: evidence.map((row) => [row.id, row.rawHash]).sort(),
          },
          this.deps.hasher,
        ),
        observations: candidates
          .filter((row) => row.kind === 'fx')
          .map((row) => ({
            asOf: String(row.payload.asOf),
            from: String(row.payload.from),
            to: String(row.payload.to),
            rate: String(row.payload.rate),
            provider: String(row.payload.provider),
          })),
        evidence: evidence.map((row) => ({
          sourceUrl: row.sourceUrl,
          rawHash: row.rawHash,
          parserVersion: row.parserVersion,
        })),
        rightsEvidence: policy?.rights.evidence ?? null,
      }
    })
  }
  async execute(
    context: RequestContext,
    request: { readonly runId: string; readonly expectedDigest: string; readonly reason: string },
  ) {
    if (
      context.actor.kind !== 'user' ||
      !authorize(context.actor, 'catalog.publish', { kind: 'public' }).allowed
    )
      throw new PlatformError('FORBIDDEN')
    if (!request.reason.trim() || request.reason.length > 500)
      throw new PlatformError('VALIDATION_FAILED')
    return this.deps.unitOfWork.run(async (tx) => {
      const run = await tx.ingestion.findRun(request.runId, true)
      const state = await tx.pipeline?.find(request.runId)
      if (
        !run ||
        run.scope.kind !== 'public' ||
        run.status !== 'completed' ||
        !state ||
        state.status !== 'held' ||
        state.reason !== 'INITIAL_FX_REVIEW_REQUIRED'
      )
        throw new PlatformError('VALIDATION_FAILED')
      const source = await tx.ingestion.findSource(run.sourceId)
      const policy = source ? await tx.pipeline!.policy(source.connectorType) : null
      if (
        !source ||
        source.kind !== 'fx' ||
        !policy ||
        !pipelineRightsAllowed(policy, context.now.toISOString())
      )
        throw new PlatformError('FORBIDDEN')
      const candidates = await tx.ingestion.listCandidates(run.id)
      const evidence = await tx.ingestion.listEvidence(run.id)
      const digest = await contentHash(
        {
          candidates: candidates.map((row) => [row.id, row.contentHash]).sort(),
          evidence: evidence.map((row) => [row.id, row.rawHash]).sort(),
        },
        this.deps.hasher,
      )
      if (digest !== request.expectedDigest) throw new PlatformError('REVISION_CONFLICT')
      if (
        !candidates.length ||
        candidates.length !== run.recordCount ||
        evidence.length !== run.pageCount ||
        candidates.some(
          (row) =>
            row.kind !== 'fx' ||
            row.issues.length > 0 ||
            row.payload.provider !== 'ECB' ||
            row.payload.from !== 'USD' ||
            row.payload.to !== 'KRW' ||
            typeof row.payload.rate !== 'string' ||
            !Decimal.parse(row.payload.rate).isPositive() ||
            String(row.payload.asOf) > context.now.toISOString().slice(0, 10),
        )
      )
        throw new PlatformError('VALIDATION_FAILED')
      const next = {
        ...state,
        stage: 'manifest' as const,
        status: 'pending' as const,
        reason: null,
        verifiedAt: context.now.toISOString(),
        publishedAt: context.now.toISOString(),
        updatedAt: context.now.toISOString(),
      }
      await tx.pipeline!.save(next)
      await tx.pipeline!.event(
        run.id,
        context.requestId,
        'initial_fx_reviewed',
        {
          expectedDigest: digest,
          reason: request.reason.trim(),
          actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
        },
        context.now,
      )
      return next
    })
  }
}
