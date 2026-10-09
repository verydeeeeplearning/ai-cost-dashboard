import 'server-only'
import type {
  ProviderOfferingUnitOfWork,
  ProviderOfferingReadPorts,
  ProviderOfferingWritePorts,
} from '@/application/providers/ports/provider-offering-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PlatformDatabase } from './repositories/platform-database'
import { DrizzleEnterpriseUnitOfWork } from './enterprise-unit-of-work'

/** 공통 snapshot의 같은 DB와 감사·멱등 포트를 재사용한다. */
export class DrizzleProviderOfferingUnitOfWork implements ProviderOfferingUnitOfWork {
  private readonly common: DrizzleEnterpriseUnitOfWork
  constructor(db: PlatformDatabase) {
    this.common = new DrizzleEnterpriseUnitOfWork(db)
  }
  readSnapshot<T>(work: (tx: ProviderOfferingReadPorts) => Promise<T>) {
    return this.common.readSnapshot((tx) => {
      if (!tx.providerOfferings) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      return work({ ...tx, providerOfferings: tx.providerOfferings })
    })
  }
  writeSnapshot<T>(work: (tx: ProviderOfferingWritePorts) => Promise<T>) {
    return this.common.writeSnapshot((tx) => {
      if (!tx.providerOfferings) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      return work({ ...tx, providerOfferings: tx.providerOfferings })
    })
  }
  run<T>(work: (tx: ProviderOfferingWritePorts) => Promise<T>) {
    return this.common.run((tx) => {
      if (!tx.providerOfferings) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      return work({ ...tx, providerOfferings: tx.providerOfferings })
    })
  }
}
