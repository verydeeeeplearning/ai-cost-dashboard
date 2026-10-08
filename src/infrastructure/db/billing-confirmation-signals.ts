import 'server-only'
import type { PlatformDatabase } from './repositories/platform-database'
import { createObservationTransactionalPorts } from './enterprise-observation-unit-of-work'
import { DrizzleBillingScopeMappingRepository } from './repositories/billing-scope-mapping-repository'
import { DrizzleBillingCorrectionImpactReader } from './repositories/billing-correction-impact-reader'
import { recordBillingCorrectionSignals } from '@/application/enterprise/use-cases/record-billing-correction-signals'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
/** 확정 명령의 실제 transaction을 사용하며 별도 transaction을 열지 않는다. */
export function createBillingConfirmationSignals(db: PlatformDatabase) {
  const tx = createObservationTransactionalPorts(db),
    mappings = new DrizzleBillingScopeMappingRepository(db, false, tx)
  return recordBillingCorrectionSignals({
    tx,
    impacts: new DrizzleBillingCorrectionImpactReader(db, mappings, tx.observations),
    hasher: new Sha256Hasher(),
    ids: new CryptoIdGenerator(),
    audit: recordEnterpriseObservationAudit,
  })
}
