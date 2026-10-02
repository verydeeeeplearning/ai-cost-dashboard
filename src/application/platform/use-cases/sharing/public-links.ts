import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Hasher } from '@/application/ports/hasher'
import type {
  DocumentExporter,
  ResultExporter,
  ExportedFile,
} from '@/application/ports/result-exporter'
import type { TokenGenerator } from '@/application/platform/ports/token-generator'
import type {
  PublicLinkDto,
  IssuedPublicLinkDto,
  OrganizationPublicLinkDto,
  SharedRevisionDto,
} from '@/application/platform/dtos/sharing'
import type { StoredPublicLink } from '@/application/platform/ports/public-links'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { assertQuota } from '@/application/platform/revision-writer'
import { resultTableFromDocument } from '@/application/platform/calculation/result-table'
import { revokePublicLink } from '@/domain/platform/sharing/public-link'
import type { CalculationManifest } from '@/domain/platform/calculations/manifest'
import { requireRevision } from '../calculations/calculation-context'
import { withProjectTransaction } from '../projects/project-context'
import { projectUserRef } from '../projects/project-mappers'
import { requireOrganization } from '../organizations/require-organization'
import { loadModelPerformanceReferences } from '@/application/scenario/model-performance-references'

type Uow = UnitOfWork<ProjectTransactionalPorts>
interface IssueDependencies {
  readonly unitOfWork: Uow
  readonly ids: IdGenerator
  readonly hasher: Hasher
  readonly tokens: TokenGenerator
}

/** 발급 뒤에도 현재 발행 범위를 재검사한다. 내부 원문과 파생 점수는 공개 응답 전에 거부한다. */
async function requirePublicReferences(tx: ProjectTransactionalPorts, raw: unknown): Promise<void> {
  const input = raw as ScenarioInput
  if (
    input.references?.contractReleaseId != null ||
    input.references?.exchangeRate?.provider === 'organization'
  )
    throw new PlatformError('PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN')
  try {
    await loadModelPerformanceReferences(
      input,
      { modelPerformance: tx.modelPerformanceSnapshots },
      undefined,
      true,
    )
  } catch {
    throw new PlatformError('PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN')
  }
}
export async function publicLinkDto(
  tx: ProjectTransactionalPorts,
  link: StoredPublicLink,
): Promise<PublicLinkDto> {
  return {
    id: link.id,
    revisionId: link.revisionId,
    createdBy: await projectUserRef(tx, link.createdBy),
    createdAt: link.createdAt.toISOString(),
    revokedBy: link.revokedBy ? await projectUserRef(tx, link.revokedBy) : null,
    revokedAt: link.revokedAt?.toISOString() ?? null,
  }
}
export class ListRevisionPublicLinks {
  constructor(private readonly uow: Uow) {}
  execute(context: RequestContext, revisionId: string) {
    return withProjectTransaction(this.uow, null, context, false, async (tx) => {
      const { revision } = await requireRevision(
        tx,
        context,
        revisionId,
        'public_link.list_revision',
      )
      const rows = await tx.publicLinks.listByRevision(revision.organizationId, revision.id)
      const items = []
      for (const row of rows) items.push(await publicLinkDto(tx, row))
      return { items }
    })
  }
}
export class IssuePublicLink {
  constructor(private readonly d: IssueDependencies) {}
  execute(
    context: RequestContext,
    revisionId: string,
    acknowledged: boolean,
    origin: string,
    transaction?: ProjectTransactionalPorts | null,
  ): Promise<IssuedPublicLinkDto> {
    return withProjectTransaction(this.d.unitOfWork, transaction, context, true, async (tx) => {
      if (acknowledged !== true) throw new PlatformError('VALIDATION_FAILED')
      const { revision } = await requireRevision(tx, context, revisionId, 'public_link.issue', true)
      await requirePublicReferences(tx, revision.input)
      const described = await tx.releaseReferences?.describe(revision.referenceReleaseId)
      if (described?.scope === 'organization')
        throw new PlatformError('PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN')
      const metadata = await tx.catalogMetadata.get(revision.referenceReleaseId)
      if (metadata?.scope !== 'public') throw new PlatformError('FORBIDDEN')
      assertQuota(
        'activeLinksPerRevision',
        await tx.publicLinks.countActive(revision.organizationId, revision.id),
      )
      const token = await this.d.tokens.randomToken()
      const link: StoredPublicLink = {
        id: this.d.ids.next(),
        organizationId: revision.organizationId,
        revisionId: revision.id,
        tokenHash: await this.d.hasher.sha256Hex(token),
        createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
        createdAt: context.now,
        revokedBy: null,
        revokedAt: null,
      }
      await tx.publicLinks.insert(link)
      await recordAuditEvent(
        context,
        {
          organizationId: link.organizationId,
          action: 'public_link.issued',
          targetId: link.id,
          afterRevisionId: revision.id,
          details: {},
        },
        tx.audit,
      )
      return { link: await publicLinkDto(tx, link), token, url: `${origin}/shared#link=${token}` }
    })
  }
}
export class RevokePublicLink {
  constructor(private readonly uow: Uow) {}
  execute(
    context: RequestContext,
    id: string,
    transaction?: ProjectTransactionalPorts | null,
  ): Promise<PublicLinkDto> {
    return withProjectTransaction(this.uow, transaction, context, true, async (tx) => {
      const orgs =
        context.actor.kind === 'user' ? context.actor.memberships.map((m) => m.organizationId) : []
      const initial = await tx.publicLinks.findInOrganizations(id, orgs)
      if (!initial) throw new PlatformError('NOT_FOUND')
      await requireRevision(tx, context, initial.revisionId, 'public_link.revoke', true)
      const link = await tx.publicLinks.findInOrganizations(id, [initial.organizationId], true)
      if (!link) throw new PlatformError('NOT_FOUND')
      if (link.revokedAt) return publicLinkDto(tx, link)
      const userId = context.actor.kind === 'user' ? context.actor.userId : ''
      const revoked = revokePublicLink(link, userId, context.now)
      await tx.publicLinks.revoke(revoked)
      const membership = await tx.memberships.findActive(link.organizationId, userId)
      await recordAuditEvent(
        context,
        {
          organizationId: link.organizationId,
          action: 'public_link.revoked',
          targetId: id,
          beforeRevisionId: link.revisionId,
          details: { byAdmin: membership?.roles.includes('admin') ?? false },
        },
        tx.audit,
      )
      return publicLinkDto(tx, revoked)
    })
  }
}
export class ListOrganizationPublicLinks {
  constructor(private readonly uow: Uow) {}
  execute(
    context: RequestContext,
    organizationId: string,
    query: { status: 'active' | 'revoked' | 'all'; limit: number; cursor?: string },
  ) {
    return withProjectTransaction(this.uow, null, context, false, async (tx) => {
      await requireOrganization(tx, context, organizationId, 'public_link.list_organization')
      const page = await tx.publicLinks.listByOrganization(
        organizationId,
        query.status,
        query.limit,
        query.cursor,
      )
      const items: OrganizationPublicLinkDto[] = []
      for (const row of page.items) {
        const { revision, scenario, project } = await requireRevision(
          tx,
          context,
          row.revisionId,
          'public_link.list_organization',
        )
        items.push({
          ...(await publicLinkDto(tx, row)),
          project: { id: project.id, name: project.name },
          scenario: { id: scenario.id, name: scenario.name },
          revisionNumber: revision.number,
        })
      }
      return { items, nextCursor: page.nextCursor }
    })
  }
}
export class ViewSharedRevision {
  constructor(private readonly d: { readonly unitOfWork: Uow; readonly hasher: Hasher }) {}
  async execute(token: string): Promise<SharedRevisionDto> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new PlatformError('PUBLIC_LINK_NOT_FOUND')
    const hash = await this.d.hasher.sha256Hex(token)
    return this.d.unitOfWork.run(async (tx) => {
      const link = await tx.publicLinks.findActiveByHash(hash)
      if (!link) throw new PlatformError('PUBLIC_LINK_NOT_FOUND')
      const revision = await tx.revisions.findInOrganizations(link.revisionId, [
        link.organizationId,
      ])
      if (!revision) throw new PlatformError('PUBLIC_LINK_NOT_FOUND')
      await requirePublicReferences(tx, revision.input)
      const scenario = await tx.scenarios.findInOrganizations(revision.scenarioId, [
        link.organizationId,
      ])
      if (!scenario) throw new PlatformError('PUBLIC_LINK_NOT_FOUND')
      const runs = await tx.runs.listByRevision(link.organizationId, revision.id)
      const run = runs.find((item) => item.status === 'completed') ?? runs[0]
      const release = await tx.referenceData.getRelease(revision.referenceReleaseId)
      const described = await tx.releaseReferences?.describe(revision.referenceReleaseId)
      if (
        described?.scope === 'organization' ||
        (await tx.catalogMetadata.get(revision.referenceReleaseId))?.scope !== 'public'
      )
        throw new PlatformError('PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN')
      if (
        run?.resultDocument?.version === 2 &&
        run.resultDocument.decisionEvidence.modelPerformance.some(
          (row) => row.scope.kind !== 'public',
        )
      )
        throw new PlatformError('PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN')
      const { scenarioRevisionId: _privateId, ...manifest } =
        (run?.manifest as CalculationManifest) ?? ({} as CalculationManifest)
      void _privateId
      return {
        scenarioName: scenario.name,
        revisionNumber: revision.number,
        savedAt: revision.createdAt.toISOString(),
        input: revision.input as ScenarioInput,
        release: {
          releaseId: release.releaseId,
          title: release.title,
          priceAsOf: release.priceAsOf,
          verification: release.verification,
        },
        run: run
          ? {
              calculationKey: run.calculationKey,
              status: run.status as 'completed' | 'failed',
              completeness: run.completeness,
              engineVersion: run.engineVersion,
              manifest,
              resultDocument: run.resultDocument,
              resultHash: run.resultHash,
              createdAt: run.createdAt.toISOString(),
            }
          : null,
      }
    })
  }
}
export class ExportSharedRevision {
  constructor(
    private readonly d: {
      readonly view: ViewSharedRevision
      readonly csv: ResultExporter
      readonly json: DocumentExporter
    },
  ) {}
  async execute(token: string, format: 'json' | 'csv'): Promise<ExportedFile> {
    const shared = await this.d.view.execute(token),
      document = shared.run?.resultDocument
    if (!document || shared.run?.status !== 'completed')
      throw new PlatformError('RUN_FAILED', undefined, { status: 409 })
    const name = `ai-cost-${document.record.runId}`
    return format === 'json'
      ? this.d.json.exportDocument(document, name)
      : this.d.csv.exportTable(resultTableFromDocument(document), name)
  }
}
