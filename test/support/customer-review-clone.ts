import { createHash } from 'node:crypto'
import { randomUUID } from 'node:crypto'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseCustomerReviewCreation } from '@/application/enterprise/ports/customer-review-repository'
import type {
  EnterpriseCustomerReviewAuditEvent,
  EnterpriseCustomerReviewReadPorts,
  EnterpriseCustomerReviewUnitOfWork,
  EnterpriseCustomerReviewWritePorts,
} from '@/application/enterprise/ports/customer-review-unit-of-work'
import type { EnterpriseCurrentAccessRequest } from '@/application/enterprise/ports/current-access-reader'
import type { CustomerReviewPublicReference } from '@/domain/enterprise/customer-review'
import { ORG_ID, USER_ID } from './platform-db'

/** 원자적 port 계약을 시험하는 memory adapter다. 실제 DB rollback·실인증의 증거가 아니다. */
export function customerReviewFixture() {
  const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
  const actor = {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  }
  const context = { actor, requestId: 'mock-customer-clone', now: new Date('2026-10-08T00:00:00Z') }
  const publicReferences: CustomerReviewPublicReference[] = [
    { kind: 'gpu_price', revisionId: 'gpu-prices-2026-10', entryId: 'aws-h100-on-demand' },
  ]
  const state = {
    creations: [] as EnterpriseCustomerReviewCreation[],
    audit: [] as EnterpriseCustomerReviewAuditEvent[],
    writeAllowed: true,
    readAllowed: true,
    referenceAllowed: true,
    auditFails: false,
    revokeAfterCommit: false,
    revokeAfterRead: false,
    revokeReferenceAfterCommit: false,
    access: [] as EnterpriseCurrentAccessRequest[],
    publicChecks: 0,
    runs: 0,
    reads: 0,
    locks: 0,
    ids: 0,
  }
  const copy = <T>(value: T): T => structuredClone(value)
  const key = (row: EnterpriseCustomerReviewCreation, org: string, user: string, command: string) =>
    row.organizationId === org &&
    row.dataMode === 'customer' &&
    row.actorUserId === user &&
    row.logicalCommandId === command
  const access = async (request: EnterpriseCurrentAccessRequest, write: boolean) => {
    state.access.push(copy(request))
    if (request.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    if (request.organizationId !== ORG_ID || request.actor.userId !== USER_ID)
      throw new PlatformError('NOT_FOUND')
    if (!(write ? state.writeAllowed : state.readAllowed)) throw new PlatformError('FORBIDDEN')
    return copy(actor)
  }
  let tail: Promise<void> = Promise.resolve()
  const unitOfWork: EnterpriseCustomerReviewUnitOfWork = {
    async run<T>(work: (ports: EnterpriseCustomerReviewWritePorts) => Promise<T>): Promise<T> {
      const previous = tail
      let release!: () => void
      tail = new Promise<void>((done) => {
        release = done
      })
      await previous
      state.runs++
      const creations = copy(state.creations),
        audit = copy(state.audit)
      const ports: EnterpriseCustomerReviewWritePorts = {
        currentAccess: {
          requireReadAccess: (request) => access(request, false),
          requireWriteAccess: (request) => access(request, true),
        },
        publicReferences: {
          requireLinkAccess: async (request) => {
            state.publicChecks++
            if (!state.referenceAllowed) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
            if (
              !publicReferences.some(
                (ref) => JSON.stringify(ref) === JSON.stringify(request.reference),
              )
            )
              throw new PlatformError('NOT_FOUND')
          },
        },
        customerReviews: {
          lockCommand: async () => {
            state.locks++
          },
          findCreation: async (requestedScope, user, command) =>
            copy(
              creations.find(
                (row) =>
                  key(row, requestedScope.organizationId, user, command) &&
                  requestedScope.dataMode === row.dataMode,
              ) ?? null,
            ),
          getById: async (requestedScope, id) =>
            copy(
              creations.find(
                (row) =>
                  row.organizationId === requestedScope.organizationId &&
                  row.dataMode === requestedScope.dataMode &&
                  row.review.id === id,
              )?.review ?? null,
            ),
          insertCreation: async (row) => {
            if (
              creations.some((current) =>
                key(current, row.organizationId, row.actorUserId, row.logicalCommandId),
              )
            )
              throw new PlatformError('STALE_REVISION')
            creations.push(copy(row))
          },
        },
        customerReviewAudit: {
          append: async (event) => {
            if (state.auditFails) throw new Error('합성 감사 저장 실패')
            audit.push(copy(event))
          },
        },
      }
      try {
        const result = await work(ports)
        state.creations = creations
        state.audit = audit
        if (state.revokeAfterCommit) {
          state.readAllowed = false
          state.writeAllowed = false
        }
        if (state.revokeReferenceAfterCommit) state.referenceAllowed = false
        return copy(result)
      } finally {
        release()
      }
    },
    async readSnapshot<T>(
      work: (ports: EnterpriseCustomerReviewReadPorts) => Promise<T>,
    ): Promise<T> {
      state.reads++
      const value = await work({
        currentAccess: { requireReadAccess: (request) => access(request, false) },
        publicReferences: {
          requireLinkAccess: async (request) => {
            state.publicChecks++
            if (!state.referenceAllowed) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
            if (
              !publicReferences.some(
                (ref) => JSON.stringify(ref) === JSON.stringify(request.reference),
              )
            )
              throw new PlatformError('NOT_FOUND')
          },
        },
        customerReviews: {
          getById: async (requestedScope, id) =>
            copy(
              state.creations.find(
                (row) =>
                  row.organizationId === requestedScope.organizationId &&
                  row.dataMode === requestedScope.dataMode &&
                  row.review.id === id,
              )?.review ?? null,
            ),
        },
      })
      if (state.revokeAfterRead) state.readAllowed = false
      return value
    },
  }
  const dependencies = {
    unitOfWork,
    hasher: { sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex') },
  }
  const ids = {
    next: () => {
      state.ids++
      return randomUUID()
    },
  }
  const input = {
    scope,
    fixtureId: 'PF-Q4' as const,
    publicReferences,
    logicalCommandId: randomUUID(),
  }
  return { scope, context, publicReferences, state, dependencies, ids, input }
}
