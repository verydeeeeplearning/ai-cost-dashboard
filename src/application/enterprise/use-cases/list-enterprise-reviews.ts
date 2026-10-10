import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterprisePeriod,
  assertEnterpriseUuid,
  assertEnterpriseTimestamp,
} from '@/domain/enterprise/context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { ENTERPRISE_REVIEW_TARGETS, ENTERPRISE_REVIEW_STATUSES } from '../dtos/enterprise-reviews'
import type {
  EnterpriseReviewFilter,
  EnterpriseReviewPage,
  EnterpriseReviewItem,
  EnterpriseReviewSeek,
} from '../dtos/enterprise-reviews'
import type {
  EnterpriseReviewUnitOfWork,
  EnterpriseReviewCursorSigner,
  EnterpriseReviewReadPorts,
  EnterpriseReviewPacket,
} from '../ports/enterprise-review-reader'
export interface EnterpriseReviewDependencies {
  readonly unitOfWork: EnterpriseReviewUnitOfWork
  readonly cursorSigner: EnterpriseReviewCursorSigner
  readonly hasher: Hasher
  readonly authorizationNow?: () => Date
}
export function assertReviewFilter(filter: EnterpriseReviewFilter) {
  if (filter.period) assertEnterprisePeriod(filter.period)
  if (
    (filter.targetKind !== null && !ENTERPRISE_REVIEW_TARGETS.includes(filter.targetKind)) ||
    (filter.status !== null && !ENTERPRISE_REVIEW_STATUSES.includes(filter.status)) ||
    filter.sort !== 'created_desc_id_asc' ||
    !Number.isInteger(filter.limit) ||
    filter.limit < 1 ||
    filter.limit > 100 ||
    typeof filter.search !== 'string' ||
    filter.search.length > 200
  )
    throw new PlatformError('VALIDATION_FAILED')
}
export const defaultEnterpriseReviewFilter: EnterpriseReviewFilter = {
  period: null,
  targetKind: null,
  status: null,
  search: '',
  limit: 20,
  sort: 'created_desc_id_asc',
}
export async function reviewFullAccess(
  tx: EnterpriseReviewReadPorts,
  c: RequestContext,
  scope: EnterpriseScope,
  packet: EnterpriseReviewPacket,
  report: boolean,
  at: Date,
) {
  try {
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references: packet.references,
    })
    await tx.enterpriseReviews.requireSourceUses(
      packet,
      report ? ['read', 'internal_report'] : ['read'],
      at.toISOString(),
      c,
    )
    return true
  } catch (e) {
    if (
      e instanceof PlatformError &&
      ['FORBIDDEN', 'EVIDENCE_ACCESS_REVOKED', 'SOURCE_USE_RESTRICTED'].includes(e.code)
    )
      return false
    throw e
  }
}
export function reviewDetailPath(scope: EnterpriseScope, packet: EnterpriseReviewPacket) {
  const row = packet.candidate,
    root = `/enterprise/${scope.organizationId}`
  return row.report
    ? `${root}/reviews/${row.report.kind}/${row.report.runId}?dataMode=${scope.dataMode}`
    : `${root}/${row.targetKind === 'business_service' ? 'services' : row.targetKind === 'resource_pool' ? 'resources' : row.targetKind === 'project' ? 'projects' : 'commercial-contracts'}/${row.targetId}?dataMode=${scope.dataMode}`
}
export class ListEnterpriseReviews {
  constructor(private readonly dependencies: EnterpriseReviewDependencies) {}
  async execute(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly filter: EnterpriseReviewFilter
      readonly cursor?: string | null
    },
  ): Promise<EnterpriseReviewPage> {
    assertEnterpriseScope(input.scope)
    assertReviewFilter(input.filter)
    const filter = { ...input.filter, search: input.filter.search.trim() },
      filterHash = await this.dependencies.hasher.sha256Hex(canonicalJson(filter))
    const actor = await this.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      }),
    )
    let after: EnterpriseReviewSeek | null = null,
      asOf = c.now.toISOString()
    if (input.cursor) {
      const raw = await this.dependencies.cursorSigner.verify(input.cursor)
      try {
        if (!raw) throw new Error()
        const payload = JSON.parse(raw) as Record<string, unknown>
        if (
          Object.keys(payload).sort().join(',') !==
            'actorUserId,after,asOf,dataMode,expiresAt,filterHash,organizationId,sort,version' ||
          payload.version !== 1 ||
          payload.organizationId !== input.scope.organizationId ||
          payload.dataMode !== input.scope.dataMode ||
          payload.actorUserId !== actor.userId ||
          payload.filterHash !== filterHash ||
          payload.sort !== filter.sort ||
          typeof payload.asOf !== 'string' ||
          typeof payload.expiresAt !== 'string'
        )
          throw new Error()
        assertEnterpriseTimestamp(payload.asOf, 'asOf')
        assertEnterpriseTimestamp(payload.expiresAt, 'expiresAt')
        if (
          Date.parse(payload.expiresAt) <= c.now.getTime() ||
          Date.parse(payload.asOf) > c.now.getTime()
        )
          throw new Error()
        const seek = payload.after as EnterpriseReviewSeek
        if (
          !seek ||
          Object.keys(seek).sort().join(',') !== 'createdAt,key' ||
          typeof seek.createdAt !== 'string' ||
          typeof seek.key !== 'string'
        )
          throw new Error()
        assertEnterpriseTimestamp(seek.createdAt, 'createdAt')
        if (
          !/^(portfolio|decision|tca|economic|service|resource|contract):[a-f0-9-]{36}$/.test(
            seek.key,
          )
        )
          throw new Error()
        assertEnterpriseUuid(seek.key.split(':')[1]!)
        if (Date.parse(seek.createdAt) > Date.parse(payload.asOf)) throw new Error()
        after = seek
        asOf = payload.asOf
      } catch {
        throw new PlatformError('VALIDATION_FAILED')
      }
    }
    const initial = after,
      packets: EnterpriseReviewPacket[] = []
    let exhausted = false,
      scanned = 0
    // bounded seek scanning applies status only after current permitted projection.
    // This prevents a restricted feasibility/amount from leaking through a status filter.
    while (packets.length <= filter.limit && !exhausted && scanned < 1000) {
      const batch = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
        await tx.currentAccess.requireReadAccess({
          actor: c.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.read',
        })
        return tx.enterpriseReviews.listCandidates(
          input.scope,
          filter,
          after,
          asOf,
          Math.min(100, filter.limit + 1),
        )
      })
      if (!batch.length) {
        exhausted = true
        break
      }
      const projected = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
        await tx.currentAccess.requireReadAccess({
          actor: c.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.read',
        })
        const result: EnterpriseReviewPacket[] = []
        for (const candidate of batch) {
          const packet = await tx.enterpriseReviews.getCandidate(input.scope, candidate.key)
          if (!packet) continue
          const allowed = await reviewFullAccess(
            tx,
            c,
            input.scope,
            packet,
            false,
            this.dependencies.authorizationNow?.() ?? new Date(),
          )
          const status = allowed ? packet.status : 'restricted'
          const name = allowed ? packet.candidate.name : '접근이 제한된 항목'
          if (!name.toLowerCase().includes(filter.search.toLowerCase())) continue
          if (filter.status === null || filter.status === status) result.push({ ...packet, status })
        }
        return result
      })
      packets.push(...projected)
      scanned += batch.length
      after = { createdAt: batch.at(-1)!.createdAt, key: batch.at(-1)!.key }
      exhausted = batch.length < Math.min(100, filter.limit + 1)
    }
    const selected = packets.slice(0, filter.limit),
      hasExtra = packets.length > filter.limit
    const resume = hasExtra
      ? { createdAt: selected.at(-1)!.candidate.createdAt, key: selected.at(-1)!.candidate.key }
      : after
    // A new snapshot rechecks actor and source rights immediately before response projection.
    const items = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const output: EnterpriseReviewItem[] = []
      for (const prior of selected) {
        const p = await tx.enterpriseReviews.getCandidate(input.scope, prior.candidate.key)
        if (!p) continue
        const allowed = await reviewFullAccess(
            tx,
            c,
            input.scope,
            p,
            false,
            this.dependencies.authorizationNow?.() ?? new Date(),
          ),
          status = allowed ? p.status : 'restricted'
        if (filter.status !== null && filter.status !== status) continue
        output.push({
          ...p.candidate,
          name: allowed ? p.candidate.name : '접근이 제한된 항목',
          scope: input.scope,
          status,
          fixed: p.fixed,
          syntheticDependency: p.syntheticDependency,
          restrictions: allowed ? [] : ['CURRENT_INPUT_ACCESS_RESTRICTED'],
          detailPath: reviewDetailPath(input.scope, p),
        })
      }
      return output
    })
    const more = hasExtra || !exhausted
    const nextCursor =
      more && resume && canonicalJson(resume) !== canonicalJson(initial)
        ? await this.dependencies.cursorSigner.sign(
            canonicalJson({
              version: 1,
              organizationId: input.scope.organizationId,
              dataMode: input.scope.dataMode,
              actorUserId: actor.userId,
              filterHash,
              sort: filter.sort,
              asOf,
              expiresAt: new Date(c.now.getTime() + 15 * 60_000).toISOString(),
              after: resume,
            }),
          )
        : null
    return { items, nextCursor, filter, scope: input.scope, asOf }
  }
}
