import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseDataReference } from '../access'
import type { OperatingIdentity, OperatingRecord } from '@/domain/enterprise/operating-revisions'
import type { EnterpriseReadPorts } from './enterprise-unit-of-work'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
export interface OperatingExecutionProof {
  readonly revisionId: string
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly period: EnterprisePeriod
  readonly capacitySourceId: string
  readonly roleId: string
  readonly minutes: string
  readonly laborDatasetRevisionId: string
  readonly sourceLaborDatasetRevisionId: string
  readonly sourceAvailableMinutes: string
  readonly datumBasis: 'observed'
  readonly syntheticDependency: false
  readonly dataReferences: readonly EnterpriseDataReference[]
}
/** 실제 고객 시스템 연동은 별도 adapter가 제공한다. 계산 run은 운영 실행 증거가 아니다. */
export interface OperatingExecutionReader {
  readExecution(scope: EnterpriseScope, revisionId: string): Promise<OperatingExecutionProof | null>
}
export type OperatingSourcePorts = Pick<
  EnterpriseReadPorts,
  'services' | 'measurements' | 'fixedReferences' | 'evidence'
>
export interface OperatingRepository {
  insert(identity: OperatingIdentity): Promise<void>
  getById(scope: EnterpriseScope, id: string): Promise<OperatingIdentity | null>
  getRevision(scope: EnterpriseScope, revisionId: string): Promise<OperatingRecord | null>
  list(
    scope: EnterpriseScope,
    serviceId: string,
    limit: number,
  ): Promise<readonly OperatingIdentity[]>
  listRevisions(
    scope: EnterpriseScope,
    id: string,
    limit: number,
  ): Promise<readonly OperatingRecord[]>
  validateSources(
    record: OperatingRecord,
    purpose?: 'read' | 'process',
  ): Promise<readonly EnterpriseDataReference[]>
  saveRevision(
    scope: EnterpriseScope,
    input: {
      readonly revision: OperatingRecord
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
}
