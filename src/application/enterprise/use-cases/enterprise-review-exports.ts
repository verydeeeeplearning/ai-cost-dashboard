import { canonicalJson } from '@/application/mappers/canonical-json'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { EnterpriseReviewReport } from '../dtos/enterprise-reviews'
import {
  ENTERPRISE_REVIEW_ARTIFACT_MAX_BYTES,
  type EnterpriseReviewArtifactFormat,
  type EnterpriseReviewArtifactHasher,
  type EnterpriseReviewExportReceipt,
  type EnterpriseReviewExportUnitOfWork,
  type EnterpriseReviewExportWritePorts,
  type EnterpriseReviewExportReadPorts,
  type StoredEnterpriseReviewExport,
} from '../ports/enterprise-review-export'
import type {
  EnterpriseReviewReportRequest,
  EnterpriseReviewPdfRenderer,
  EnterpriseReviewReadPorts,
} from '../ports/enterprise-review-reader'
import { ExportPortfolioReview } from './export-portfolio-review'
import type { EnterpriseReviewDependencies } from './list-enterprise-reviews'

export interface CreateEnterpriseReviewExportInput extends EnterpriseReviewReportRequest {
  readonly projection: 'full' | 'restricted'
  readonly logicalCommandId: string
  readonly artifactFormat: EnterpriseReviewArtifactFormat
}
export interface EnterpriseReviewExportDependencies extends EnterpriseReviewDependencies {
  readonly unitOfWork: EnterpriseReviewExportUnitOfWork
  readonly ids: IdGenerator
  readonly artifactHasher: EnterpriseReviewArtifactHasher
  readonly pdfRenderer: EnterpriseReviewPdfRenderer
  readonly exportWriterEnabled: boolean
}
export interface PreparedEnterpriseReviewExport {
  readonly commandHash: string
  readonly actorUserId: string
  readonly report: EnterpriseReviewReport | null
  readonly artifact: StoredEnterpriseReviewExport['artifact'] | null
}
/** 준비 단계만 렌더링한다. 확정·감사·멱등 저장과 응답마다 현재 권리를 다시 확인한다. */
export class EnterpriseReviewExports {
  constructor(private readonly dependencies: EnterpriseReviewExportDependencies) {}
  private async commandHash(input: CreateEnterpriseReviewExportInput) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.logicalCommandId)
    if (
      !['csv', 'pdf'].includes(input.artifactFormat) ||
      !['full', 'restricted'].includes(input.projection)
    )
      throw new PlatformError('VALIDATION_FAILED')
    return this.dependencies.hasher.sha256Hex(
      canonicalJson({
        scope: input.scope,
        kind: input.kind,
        runId: input.runId,
        expectedFingerprint: input.expectedFingerprint,
        projection: input.projection,
        artifactFormat: input.artifactFormat,
        returnPath: input.returnPath ?? null,
        returnFilter: input.returnFilter ?? null,
        returnPeriod: input.returnPeriod ?? null,
      }),
    )
  }
  private reports(ports?: EnterpriseReviewReadPorts) {
    return new ExportPortfolioReview({
      ...this.dependencies,
      ...(ports
        ? {
            unitOfWork: {
              readSnapshot: async <T>(work: (tx: EnterpriseReviewReadPorts) => Promise<T>) =>
                work(ports),
            },
          }
        : {}),
    })
  }
  private async currentStored(
    c: RequestContext,
    tx: EnterpriseReviewReadPorts,
    stored: StoredEnterpriseReviewExport,
  ) {
    const r = stored.receipt
    const current = await this.reports(tx).read(c, {
      scope: { organizationId: r.organizationId, dataMode: r.dataMode },
      kind: r.fixed.kind,
      runId: r.fixed.runId,
      expectedFingerprint: r.fixed.fingerprint,
      projection: r.outputPolicy.projection,
      returnPath: r.returnPosition.path,
      returnFilter: r.returnPosition.filter,
      returnPeriod: r.returnPosition.period,
    })
    if (current.projectionHash !== r.projectionHash) throw new PlatformError('FORBIDDEN')
  }
  async prepare(
    c: RequestContext,
    input: CreateEnterpriseReviewExportInput,
  ): Promise<PreparedEnterpriseReviewExport> {
    if (!this.dependencies.exportWriterEnabled)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const commandHash = await this.commandHash(input)
    const prior = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      const actor = await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const stored = await tx.reviewExports.getByCommand(
        input.scope,
        actor.userId,
        input.logicalCommandId,
      )
      if (stored) {
        if (stored.receipt.commandHash !== commandHash)
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        await this.currentStored(c, tx, stored)
      }
      return { actorUserId: actor.userId, stored }
    })
    if (prior.stored)
      return { commandHash, actorUserId: prior.actorUserId, report: null, artifact: null }
    const reports = this.reports()
    const rendered =
      input.artifactFormat === 'pdf' ? await reports.pdf(c, input) : await reports.csv(c, input)
    const artifact: StoredEnterpriseReviewExport['artifact'] =
      'bytes' in rendered
        ? { mimeType: 'application/pdf', bytes: rendered.bytes }
        : { mimeType: 'text/csv; charset=utf-8', bytes: new TextEncoder().encode(rendered.content) }
    if (artifact.bytes.length === 0 || artifact.bytes.length > ENTERPRISE_REVIEW_ARTIFACT_MAX_BYTES)
      throw new PlatformError('PAYLOAD_TOO_LARGE')
    return { commandHash, actorUserId: prior.actorUserId, report: rendered.report, artifact }
  }
  async commit(
    c: RequestContext,
    input: CreateEnterpriseReviewExportInput,
    prepared: PreparedEnterpriseReviewExport,
    transaction?: EnterpriseReviewExportWritePorts,
  ): Promise<EnterpriseReviewExportReceipt> {
    if (!this.dependencies.exportWriterEnabled)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const commandHash = await this.commandHash(input)
    if (commandHash !== prepared.commandHash) throw new PlatformError('INTEGRITY_VIOLATION')
    const work = async (tx: EnterpriseReviewExportWritePorts) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      if (actor.userId !== prepared.actorUserId) throw new PlatformError('FORBIDDEN')
      const existing = await tx.reviewExports.getByCommand(
        input.scope,
        actor.userId,
        input.logicalCommandId,
      )
      if (existing) {
        if (existing.receipt.commandHash !== commandHash)
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        await this.currentStored(c, tx, existing)
        return existing.receipt
      }
      if (!prepared.report || !prepared.artifact) throw new PlatformError('INTEGRITY_VIOLATION')
      const report = await this.reports(tx).read(c, input)
      if (report.projectionHash !== prepared.report.projectionHash)
        throw new PlatformError('FORBIDDEN')
      const id = this.dependencies.ids.next(),
        receipt: EnterpriseReviewExportReceipt = {
          ...input.scope,
          format: 'ai-cost-dashboard/enterprise-review-export',
          version: 1,
          id,
          actorUserId: actor.userId,
          logicalCommandId: input.logicalCommandId,
          commandHash,
          fixed: report.fixed,
          engineRefs: report.engineRefs,
          projectionHash: report.projectionHash,
          contentHash: await this.dependencies.artifactHasher.sha256Bytes(prepared.artifact.bytes),
          outputPolicy: report.outputPolicy,
          artifactFormat: input.artifactFormat,
          storageReference: `enterprise-review-export/${id}`,
          returnPosition: report.returnPosition,
          syntheticDependency: report.syntheticDependency,
          createdAt: c.now.toISOString(),
        }
      await tx.reviewExports.insert({ receipt, artifact: prepared.artifact })
      try {
        await recordAuditEvent(
          { ...c, actor },
          {
            organizationId: input.scope.organizationId,
            action: 'enterprise.evaluation_exported',
            targetId: report.fixed.runId,
            details: {
              runId: report.fixed.runId,
              format: input.artifactFormat,
              projectionPolicyVersion: `enterprise-review-output-1-${report.outputPolicy.projection}`,
              fingerprint: report.fixed.fingerprint,
            },
          },
          tx.audit,
        )
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      return receipt
    }
    return transaction ? work(transaction) : this.dependencies.unitOfWork.writeSnapshot(work)
  }
  async authorizeReplay(
    c: RequestContext,
    input: CreateEnterpriseReviewExportInput,
    transaction?: EnterpriseReviewExportWritePorts,
  ) {
    const hash = await this.commandHash(input)
    const work = async (tx: EnterpriseReviewExportWritePorts) => {
      const actor = await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const stored = await tx.reviewExports.getByCommand(
        input.scope,
        actor.userId,
        input.logicalCommandId,
      )
      if (stored) {
        if (stored.receipt.commandHash !== hash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        await this.currentStored(c, tx, stored)
      } else await this.reports(tx).read(c, input)
    }
    return transaction ? work(transaction) : this.dependencies.unitOfWork.writeSnapshot(work)
  }
  async read(
    c: RequestContext,
    scope: EnterpriseScope,
    id: string,
    transaction?: EnterpriseReviewExportReadPorts,
  ): Promise<StoredEnterpriseReviewExport> {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    const work = async (tx: EnterpriseReviewExportReadPorts) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const stored = await tx.reviewExports.getById(scope, id)
      if (!stored) throw new PlatformError('NOT_FOUND')
      await this.currentStored(c, tx, stored)
      return stored
    }
    if (transaction) return work(transaction)
    await this.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      }),
    )
    return this.dependencies.unitOfWork.readSnapshot(work)
  }
}
