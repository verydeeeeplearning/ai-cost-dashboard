import { randomUUID } from 'node:crypto'
import { createTestDatabase } from './db'
import { sharedFixture, sharedId, sharedScope } from './shared-resource-allocation-fixture'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createSharedResourceLedgerRoutes } from '@/infrastructure/http/routes/tca-shared-resource-ledgers-api'
import { SharedResourceLedgerCommands } from '@/application/tca/shared-resource-ledger-commands'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'

export async function createSharedResourceProductionFixture() {
  const database = await createTestDatabase(),
    fixed = sharedFixture(),
    scope = sharedScope
  await database.client.query(
    `insert into users(id,clerk_user_id,email,display_name) values($1,'shared-synthetic','shared@example.com','합성 관리자')`,
    [sharedId(2)],
  )
  await database.client.query(
    `insert into organizations(id,name,kind,created_by) values($1,'합성 공유 시험','team',$2)`,
    [scope.organizationId, sharedId(2)],
  )
  await database.client.query(
    `insert into memberships(organization_id,user_id,roles,status) values($1,$2,array['admin']::text[],'active')`,
    [scope.organizationId, sharedId(2)],
  )
  const unitOfWork = new DrizzleEnterpriseUnitOfWork(database.db)
  const identity = (r: EnterpriseRevision) => ({
    ...scope,
    id: r.entityId,
    currentRevisionId: null,
    generation: 0,
    createdAt: r.createdAt,
    updatedAt: r.createdAt,
    createdBy: r.createdBy,
    archivedAt: null,
  })
  await unitOfWork.writeSnapshot(async (tx) => {
    for (const s of fixed.services) {
      await tx.services.insert(identity(s))
      if (
        !(await tx.services.saveRevision(scope, {
          serviceId: s.entityId,
          revision: { ...s, payloadHash: computeInvestmentRevisionHash(s) },
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw Error('service CAS')
    }
    await tx.resources.insert(identity(fixed.pool))
    if (
      !(await tx.resources.saveRevision(scope, {
        revision: { ...fixed.pool, payloadHash: computeInvestmentRevisionHash(fixed.pool) },
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw Error('pool CAS')
    await tx.allocations.insertAllocation(identity(fixed.allocation), fixed.allocation)
    if (
      !(await tx.allocations.saveAllocationRevision(scope, {
        revision: {
          ...fixed.allocation,
          payloadHash: computeInvestmentRevisionHash(fixed.allocation),
        },
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw Error('allocation CAS')
    await tx.costLedgers.insertBoundaryRevision({
      ...fixed.boundary,
      payloadHash: computeTcaRevisionHash(fixed.boundary),
    })
  })
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: sharedId(2),
      verifiedEmail: 'shared@example.com',
      memberships: [{ organizationId: scope.organizationId, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: randomUUID(),
    now: new Date('2026-11-01T00:00:00Z'),
  }
  const currentAccess = new DrizzleEnterpriseCurrentAccessReader(database.db),
    hasher = new NodeSha256Hasher(),
    deps = {
      unitOfWork,
      currentAccess,
      hasher,
      ids: { next: randomUUID },
      capabilities: enterpriseCapabilities({ tca: true }),
    },
    config = parsePlatformConfig({
      DATABASE_URL: 'postgresql://fixture.invalid/local',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
  if (!config.ok) throw Error('synthetic config')
  const routes = createSharedResourceLedgerRoutes({
    ...deps,
    config: config.config,
    requestId: randomUUID,
    requestNow: () => context.now,
    now: () => 0,
    log: () => {},
    currentActor: { current: async () => context.actor },
    idempotency: { unitOfWork, store: new DrizzleIdempotencyStore(database.db), hasher },
  })
  const commands = new SharedResourceLedgerCommands(deps),
    tca = new TcaEvaluations(deps),
    selection = {
      scope,
      allocationRevisionId: fixed.allocation.id,
      boundaryRevisionId: fixed.boundary.id,
    },
    body = {
      dataMode: 'demo',
      allocationRevisionId: selection.allocationRevisionId,
      boundaryRevisionId: selection.boundaryRevisionId,
    }
  const post = (
    key: 'sharedResourcePreview' | 'sharedResourceCreate',
    value: unknown,
    idem = randomUUID(),
  ) =>
    routes[key](
      new Request('http://localhost/api', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer synthetic-local',
          origin: 'http://localhost',
          'Idempotency-Key': idem,
        },
        body: JSON.stringify(value),
      }),
      { params: Promise.resolve({ organizationId: scope.organizationId }) },
    )
  return { database, fixed, scope, context, deps, routes, commands, tca, selection, body, post }
}
