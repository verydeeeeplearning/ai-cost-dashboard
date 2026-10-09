import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  ProviderOffering,
  ProviderOfferingRevision,
  ProviderPriceRevision,
  ProviderFrozenInput,
} from '@/domain/providers/provider-offering'
import type {
  ProviderApplicationHead,
  ProviderApplicationRevision,
  ProviderEvidenceChannel,
} from '@/domain/providers/provider-evidence-applicability'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseCurrentWriteAccessReader } from '@/application/enterprise/ports/current-access-reader'
import type { TransactionalPorts } from '@/application/platform/ports/unit-of-work'
export interface ProviderOfferingRepository {
  list(scope: EnterpriseScope, limit: number): Promise<readonly ProviderOffering[]>
  getOffering(scope: EnterpriseScope, id: string): Promise<ProviderOffering | null>
  getRevision(scope: EnterpriseScope, id: string): Promise<ProviderOfferingRevision | null>
  getPrice(scope: EnterpriseScope, id: string): Promise<ProviderPriceRevision | null>
  getApplicationHead(
    scope: EnterpriseScope,
    revisionId: string,
    channel: ProviderEvidenceChannel,
  ): Promise<ProviderApplicationHead | null>
  getApplication(scope: EnterpriseScope, id: string): Promise<ProviderApplicationRevision | null>
  getFrozenInput(scope: EnterpriseScope, id: string): Promise<ProviderFrozenInput | null>
  insertOffering(offering: ProviderOffering, revision: ProviderOfferingRevision): Promise<void>
  appendRevision(
    revision: ProviderOfferingRevision,
    expectedRevisionId: string,
    generation: number,
  ): Promise<boolean>
  insertPrice(revision: ProviderPriceRevision): Promise<void>
  appendApplication(
    revision: ProviderApplicationRevision,
    expectedRevisionId: string | null,
    generation: number,
  ): Promise<boolean>
  insertFrozenInput(input: ProviderFrozenInput): Promise<void>
}
export type ProviderOfferingReader = Pick<
  ProviderOfferingRepository,
  | 'list'
  | 'getOffering'
  | 'getRevision'
  | 'getPrice'
  | 'getApplicationHead'
  | 'getApplication'
  | 'getFrozenInput'
>
export interface ProviderOfferingReadPorts {
  readonly providerOfferings: ProviderOfferingReader
  readonly evidence: EnterpriseReadPorts['evidence']
  readonly currentAccess: EnterpriseReadPorts['currentAccess']
}
export interface ProviderOfferingWritePorts extends ProviderOfferingReadPorts, TransactionalPorts {
  readonly providerOfferings: ProviderOfferingRepository
  readonly currentAccess: EnterpriseCurrentWriteAccessReader
}
export interface ProviderOfferingUnitOfWork {
  readSnapshot<T>(work: (tx: ProviderOfferingReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (tx: ProviderOfferingWritePorts) => Promise<T>): Promise<T>
  run<T>(work: (tx: ProviderOfferingWritePorts) => Promise<T>): Promise<T>
}
