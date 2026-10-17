import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseDecisionApiDependencies } from '@/infrastructure/http/routes/enterprise-decisions-api'
import type { BillingDemoFixtureReader } from '@/application/enterprise/ports/billing-demo-fixture-reader'
import type { PlatformDatabase } from './repositories/platform-database'
import { DrizzleBillingProductionUnitOfWork } from './billing-production-unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ArchivedBillingCsvParser1 } from '@/infrastructure/import/archives/billing-csv-1/billing-csv-parser'

export function createPresentationBillingDependencies(
  database: PlatformDatabase,
  deps: EnterpriseDecisionApiDependencies,
  fixtureReader: BillingDemoFixtureReader,
) {
  if (!deps.idempotency) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  const now = () => (deps.requestNow?.() ?? new Date()).toISOString()
  const unitOfWork = new DrizzleBillingProductionUnitOfWork(database, now)
  return {
    ...deps,
    unitOfWork,
    fixtureReader,
    parser: new ArchivedBillingCsvParser1(),
    clock: { now },
    hasher: new Sha256Hasher(),
    idempotency: { ...deps.idempotency, unitOfWork },
  }
}
