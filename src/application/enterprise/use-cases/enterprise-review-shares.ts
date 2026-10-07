import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type {
  EnterpriseReviewExportReadPorts,
  EnterpriseReviewExportWritePorts,
} from '../ports/enterprise-review-export'
import type {
  EnterpriseReviewShare,
  EnterpriseReviewShareEvent,
} from '../ports/enterprise-review-share'
import {
  EnterpriseReviewExports,
  type EnterpriseReviewExportDependencies,
} from './enterprise-review-exports'
export interface CreateEnterpriseReviewShareInput {
  readonly scope: EnterpriseScope
  readonly logicalCommandId: string
  readonly exportId: string
  readonly expectedContentHash: string
}
export class EnterpriseReviewShares {
  private readonly exports: EnterpriseReviewExports
  constructor(private readonly deps: EnterpriseReviewExportDependencies) {
    this.exports = new EnterpriseReviewExports(deps)
  }
  private enabled() {
    if (!this.deps.exportWriterEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  private async actor(
    c: RequestContext,
    scope: EnterpriseScope,
    tx: EnterpriseReviewExportWritePorts,
  ) {
    return tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
  }
  private async command(input: CreateEnterpriseReviewShareInput) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.logicalCommandId)
    assertEnterpriseUuid(input.exportId)
    if (!/^[a-f0-9]{64}$/.test(input.expectedContentHash))
      throw new PlatformError('VALIDATION_FAILED')
    return this.deps.hasher.sha256Hex(
      canonicalJson({
        scope: input.scope,
        exportId: input.exportId,
        expectedContentHash: input.expectedContentHash,
      }),
    )
  }
  private async audit(
    c: RequestContext,
    tx: EnterpriseReviewExportWritePorts,
    share: EnterpriseReviewShare,
    event: EnterpriseReviewShareEvent,
    fingerprint: string,
  ) {
    try {
      await recordAuditEvent(
        c,
        {
          organizationId: share.organizationId,
          action:
            event.action === 'created'
              ? 'enterprise.review_export_shared'
              : 'enterprise.review_export_share_revoked',
          targetId: share.id,
          details: { shareId: share.id, exportId: share.exportId, eventId: event.id, fingerprint },
        },
        tx.audit,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  async create(
    c: RequestContext,
    input: CreateEnterpriseReviewShareInput,
    tx: EnterpriseReviewExportWritePorts,
  ) {
    this.enabled()
    const commandHash = await this.command(input),
      actor = await this.actor(c, input.scope, tx)
    const stored = await this.exports.read(c, input.scope, input.exportId, tx)
    if (stored.receipt.contentHash !== input.expectedContentHash)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const prior = await tx.reviewShares.getByCommand(
      input.scope,
      actor.userId,
      input.logicalCommandId,
    )
    if (prior) {
      if (prior.commandHash !== commandHash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
      if (prior.revokedAt !== null) throw new PlatformError('NOT_FOUND')
      return prior
    }
    const share: EnterpriseReviewShare = {
      ...input.scope,
      id: this.deps.ids.next(),
      exportId: input.exportId,
      createdBy: actor.userId,
      logicalCommandId: input.logicalCommandId,
      commandHash,
      createdAt: c.now.toISOString(),
      revokedAt: null,
      revocationEventId: null,
    }
    const event: EnterpriseReviewShareEvent = {
      ...input.scope,
      id: this.deps.ids.next(),
      shareId: share.id,
      actorUserId: actor.userId,
      logicalCommandId: input.logicalCommandId,
      commandHash,
      action: 'created',
      occurredAt: share.createdAt,
    }
    await tx.reviewShares.insert(share, event)
    await this.audit({ ...c, actor }, tx, share, event, stored.receipt.fixed.fingerprint)
    return share
  }
  async authorizeCreateReplay(
    c: RequestContext,
    input: CreateEnterpriseReviewShareInput,
    tx: EnterpriseReviewExportWritePorts,
  ) {
    const commandHash = await this.command(input),
      actor = await this.actor(c, input.scope, tx)
    const stored = await this.exports.read(c, input.scope, input.exportId, tx)
    if (stored.receipt.contentHash !== input.expectedContentHash)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const share = await tx.reviewShares.getByCommand(
      input.scope,
      actor.userId,
      input.logicalCommandId,
    )
    if (share && share.commandHash !== commandHash)
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    if (share?.revokedAt !== null && share) throw new PlatformError('NOT_FOUND')
  }
  async revoke(
    c: RequestContext,
    scope: EnterpriseScope,
    shareId: string,
    logicalCommandId: string,
    tx: EnterpriseReviewExportWritePorts,
  ) {
    this.enabled()
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(shareId)
    assertEnterpriseUuid(logicalCommandId)
    const actor = await this.actor(c, scope, tx),
      share = await tx.reviewShares.getById(scope, shareId)
    if (!share) throw new PlatformError('NOT_FOUND')
    if (share.createdBy !== actor.userId) throw new PlatformError('FORBIDDEN')
    if (share.revokedAt !== null) return share
    const receipt = await tx.reviewExports.getById(scope, share.exportId)
    if (!receipt) throw new PlatformError('INTEGRITY_VIOLATION')
    const event: EnterpriseReviewShareEvent = {
      ...scope,
      id: this.deps.ids.next(),
      shareId,
      actorUserId: actor.userId,
      logicalCommandId,
      commandHash: await this.deps.hasher.sha256Hex(
        canonicalJson({ scope, shareId, action: 'revoked' }),
      ),
      action: 'revoked',
      occurredAt: c.now.toISOString(),
    }
    if (!(await tx.reviewShares.revoke(share, event))) throw new PlatformError('STALE_REVISION')
    await this.audit({ ...c, actor }, tx, share, event, receipt.receipt.fixed.fingerprint)
    return { ...share, revokedAt: event.occurredAt, revocationEventId: event.id }
  }
  async authorizeRevokeReplay(
    c: RequestContext,
    scope: EnterpriseScope,
    id: string,
    tx: EnterpriseReviewExportWritePorts,
  ) {
    const actor = await this.actor(c, scope, tx),
      share = await tx.reviewShares.getById(scope, id)
    if (!share) throw new PlatformError('NOT_FOUND')
    if (share.createdBy !== actor.userId) throw new PlatformError('FORBIDDEN')
  }
  async read(c: RequestContext, scope: EnterpriseScope, id: string, download: boolean) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    const work = async (tx: EnterpriseReviewExportReadPorts) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const share = await tx.reviewShares.getById(scope, id)
      if (!share) throw new PlatformError('NOT_FOUND')
      if (share.revokedAt !== null) {
        if (download) throw new PlatformError('NOT_FOUND')
        return { share, stored: null }
      }
      const stored = await this.exports.read(c, scope, share.exportId, tx)
      return { share, stored }
    }
    await this.deps.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      }),
    )
    return this.deps.unitOfWork.readSnapshot(work)
  }
}
