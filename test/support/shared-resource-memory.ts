import { createHash } from 'node:crypto'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { SharedResourceLedgerDependencies } from '@/application/tca/shared-resource-ledger-commands'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { requireEnterpriseAccess } from '@/application/enterprise/access'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { CostLedgerIdentity } from '@/application/tca/ports/cost-ledger-repository'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import { sharedFixture, sharedScope, sharedId } from './shared-resource-allocation-fixture'

/** SQL 저장·실제 UoW를 대신했다고 주장하지 않는 leaf 전용 메모리 포트 fixture다. */
export function createSharedResourceMemoryFixture() {
  const fixed = sharedFixture(),
    fail = { audit: false, cas: false, access: false }
  const state = {
    ledgers: [] as CostLedgerIdentity[],
    lines: [] as CostLineRevision[],
    revisions: [] as CostLedgerRevision[],
    audits: [] as NewAuditEvent[],
  }
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: sharedId(2),
      verifiedEmail: null,
      memberships: [{ organizationId: sharedScope.organizationId, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: sharedId(3),
    now: new Date('2026-10-09T00:00:00Z'),
  }
  const access = async (request: {
    actor: RequestContext['actor']
    organizationId: string
    action: Parameters<typeof requireEnterpriseAccess>[2]
    references?: Parameters<typeof requireEnterpriseAccess>[3]
  }) => {
    if (fail.access) throw new PlatformError('FORBIDDEN')
    requireEnterpriseAccess(
      request.actor,
      request.organizationId,
      request.action,
      request.references,
    )
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    return context.actor
  }
  const tx = {
    resources: {
      getRevision: async (_scope: unknown, id: string) =>
        id === fixed.pool.id ? fixed.pool : null,
    },
    allocations: {
      getAllocationRevision: async (_scope: unknown, id: string) =>
        id === fixed.allocation.id ? fixed.allocation : null,
    },
    services: {
      getRevision: async (_scope: unknown, id: string) =>
        fixed.services.find((s) => s.id === id) ?? null,
    },
    currentAccess: { requireReadAccess: access, requireWriteAccess: access },
    costLedgers: {
      getBoundaryRevision: async (_scope: unknown, id: string) =>
        id === fixed.boundary.id ? fixed.boundary : null,
      insertLedger: async (v: CostLedgerIdentity) => {
        state.ledgers.push(v)
      },
      insertCostLineRevision: async (v: CostLineRevision) => {
        state.lines.push(v)
      },
      saveLedgerRevision: async (_scope: unknown, input: { revision: CostLedgerRevision }) => {
        if (fail.cas) return false
        state.revisions.push(input.revision)
        return true
      },
      getLedgerRevision: async (_scope: unknown, id: string) =>
        state.revisions.find((v) => v.id === id) ?? null,
    },
    audit: {
      append: async (v: NewAuditEvent) => {
        if (fail.audit) throw new Error('합성 감사 실패')
        state.audits.push(v)
      },
    },
  } as unknown as EnterpriseTransactionalPorts
  const run = async <T>(work: (ports: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> => {
    const before = {
      ...state,
      ledgers: [...state.ledgers],
      lines: [...state.lines],
      revisions: [...state.revisions],
      audits: [...state.audits],
    }
    try {
      return await work(tx)
    } catch (error) {
      Object.assign(state, before)
      throw error
    }
  }
  const uow: EnterpriseUnitOfWork = {
    run,
    writeSnapshot: run,
    readSnapshot: async (work) => work(tx),
  }
  let serial = 100
  const deps: SharedResourceLedgerDependencies = {
    unitOfWork: uow,
    currentAccess: { requireReadAccess: access },
    hasher: { sha256Hex: async (v) => createHash('sha256').update(v).digest('hex') },
    ids: { next: () => sharedId(serial++) },
    capabilities: enterpriseCapabilities({ tca: true }),
  }
  const selection = {
    scope: sharedScope,
    allocationRevisionId: fixed.allocation.id,
    boundaryRevisionId: fixed.boundary.id,
  }
  return { fixed, fail, state, context, tx, uow, deps, selection }
}
