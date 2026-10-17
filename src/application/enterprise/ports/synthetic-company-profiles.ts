import type { RequestContext } from '@/application/platform/request-context'
import type {
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from './observation-unit-of-work'
import type {
  SyntheticCompanyProfile,
  SyntheticCompanySelection,
  SyntheticCompanySettings,
} from '../dtos/synthetic-company-settings'
export interface SyntheticCompanyProfileReader {
  get(
    context: RequestContext,
    selection: SyntheticCompanySelection,
    tx: ObservationReadPorts,
  ): Promise<SyntheticCompanyProfile>
  /** 명시 prepare POST의 부모 transaction에서만 정상 정의·조건을 준비합니다. */
  prepare?(
    context: RequestContext,
    selection: SyntheticCompanySelection,
    tx: ObservationTransactionalPorts,
  ): Promise<SyntheticCompanyProfile>
}
export interface SyntheticCompanySettingsCodec {
  parse(value: unknown): SyntheticCompanySettings
}
