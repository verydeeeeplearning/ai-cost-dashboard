import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { EnterpriseReadPorts } from './enterprise-unit-of-work'
import type { ObservationTransactionalPorts } from './observation-unit-of-work'
import type { BillingScopeReadUnitOfWork, BillingScopeReadPorts } from './billing-scope-reader'
import type { BillingScopeMappingRepository } from './billing-scope-mapping-repository'
export interface BillingProductionReadPorts extends EnterpriseReadPorts, BillingScopeReadPorts {
  readonly billingMappings: Pick<
    BillingScopeMappingRepository,
    'admission' | 'admissionForImport' | 'current' | 'revision' | 'validateCurrentSources'
  >
}
export type BillingProductionTransactionalPorts = BillingTransactionalPorts &
  ObservationTransactionalPorts & { readonly billingMappings: BillingScopeMappingRepository }
export interface BillingProductionUnitOfWork
  extends
    UnitOfWork<BillingProductionTransactionalPorts>,
    Omit<BillingScopeReadUnitOfWork, 'readSnapshot'> {
  readSnapshot<T>(work: (tx: BillingProductionReadPorts) => Promise<T>): Promise<T>
}
