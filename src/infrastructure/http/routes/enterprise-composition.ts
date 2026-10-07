import 'server-only'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  getEnterpriseCapabilities,
  getServerContainer,
} from '@/infrastructure/config/server-container'
import { getDatabase } from '@/infrastructure/db/client'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CryptoIdGenerator, SystemClock } from '@/infrastructure/system/system-services'
import type { RouteHandler } from '../route'
import { createEnterpriseServiceRoutes } from './enterprise-services-api'
import { createEnterpriseDecisionRoutes } from './enterprise-decisions-api'
import { createEnterpriseEvidenceRoutes } from './enterprise-evidence-api'

export function enterpriseDependencies() {
  const container = getServerContainer()
  const database = getDatabase(container.config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: EnterpriseUnitOfWork = database.ok
    ? new DrizzleEnterpriseUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable }
  const identityWork: UnitOfWork<IdentityTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db)
    : { run: unavailable }
  const hasher = new Sha256Hasher()
  return {
    ...container.routes,
    ...container.identity(identityWork),
    requestNow: () => new Date(),
    unitOfWork,
    hasher,
    ids: new CryptoIdGenerator(),
    clock: new SystemClock(),
    currentAccess: database.ok
      ? new DrizzleEnterpriseCurrentAccessReader(database.db)
      : { requireReadAccess: unavailable },
    capabilities: getEnterpriseCapabilities(),
    ...(database.ok
      ? { idempotency: { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher } }
      : {}),
  }
}

export function enterpriseEvidenceDependencies() {
  const common = enterpriseDependencies()
  return {
    ...common,
    evidenceUow: common.unitOfWork,
    evidenceReadUow: common.unitOfWork,
    evidenceWriterEnabled: process.env.ENTERPRISE_EVIDENCE_WRITES_ENABLED === 'true',
    publicEvidence: new BundledEnterprisePublicEvidenceReader(),
    recordEvidenceAudit: recordAuditEvent,
  }
}

let evidenceRoutes: ReturnType<typeof createEnterpriseEvidenceRoutes> | null = null
export function enterpriseEvidenceRoute(
  id: keyof ReturnType<typeof createEnterpriseEvidenceRoutes>,
): RouteHandler {
  return (request, context) => {
    evidenceRoutes ??= createEnterpriseEvidenceRoutes(enterpriseEvidenceDependencies())
    return evidenceRoutes[id](request, context)
  }
}

let serviceRoutes: ReturnType<typeof createEnterpriseServiceRoutes> | null = null
export function enterpriseServiceRoute(
  id: keyof ReturnType<typeof createEnterpriseServiceRoutes>,
): RouteHandler {
  return (request, context) => {
    serviceRoutes ??= createEnterpriseServiceRoutes(enterpriseDependencies())
    return serviceRoutes[id](request, context)
  }
}

let decisionRoutes: ReturnType<typeof createEnterpriseDecisionRoutes> | null = null
export function enterpriseDecisionRoute(
  id: keyof ReturnType<typeof createEnterpriseDecisionRoutes>,
): RouteHandler {
  return (request, context) => {
    decisionRoutes ??= createEnterpriseDecisionRoutes(enterpriseDependencies())
    return decisionRoutes[id](request, context)
  }
}
