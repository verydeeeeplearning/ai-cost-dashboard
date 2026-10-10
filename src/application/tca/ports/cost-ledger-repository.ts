import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { EnterpriseScope, EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { FixedChargeConversion } from './fixed-charge-conversion'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { FixedTcaFxReference } from './fixed-fx-reference'
import type { FixedTcaPriceReference } from './fixed-price-reference'

export interface CostLedgerIdentity extends EnterpriseScope {
  readonly id: string
  readonly currentRevisionId: string | null
  readonly generation: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly createdBy: string
}

/** 현재 사용자·멤버십 권한은 서버 유스케이스가 같은 transaction 안에서 검사한다. */
export interface CostLedgerRepository {
  validateDecisionFactInputs?(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
  ): Promise<readonly EnterpriseDataReference[]>
  validateProviderInputs?(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'integrity' | 'read' | 'process' | 'internal_report',
    at: string,
  ): Promise<readonly import('@/application/enterprise/access').EnterpriseDataReference[]>
  validateLegacyServiceMappings?(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'integrity' | 'read' | 'process' | 'internal_report',
    at: string,
  ): Promise<readonly EnterpriseDataReference[]>
  readChargeConversion?(
    boundary: CostBoundaryRevision,
    ref: EnterpriseEvidenceRef,
    at: string,
  ): Promise<FixedChargeConversion>
  /** 구형 포트는 연결을 생략할 수 있으며 환율 채택은 미연결 시 거부한다. */
  readFxReference?(scope: EnterpriseScope, revisionId: string): Promise<FixedTcaFxReference | null>
  readPriceReference?(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<FixedTcaPriceReference | null>
  /** New adoption resolves immutable billing aliases; historical reads keep their original UUIDs. */
  validateEconomicEvents?(ledger: CostLedgerRevision): Promise<void>
  insertLedger(ledger: CostLedgerIdentity): Promise<void>
  insertBoundaryRevision(revision: CostBoundaryRevision): Promise<void>
  insertCostLineRevision(revision: CostLineRevision): Promise<void>
  getLedger(scope: EnterpriseScope, ledgerId: string): Promise<CostLedgerIdentity | null>
  getBoundaryRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<CostBoundaryRevision | null>
  getCostLineRevision(scope: EnterpriseScope, revisionId: string): Promise<CostLineRevision | null>
  getLedgerRevision(scope: EnterpriseScope, revisionId: string): Promise<CostLedgerRevision | null>
  /** 행과 경계는 고정 개정으로 미리 저장한다. CAS false이면 원장 개정·연결 행을 저장하지 않는다. */
  saveLedgerRevision(
    scope: EnterpriseScope,
    input: {
      readonly revision: CostLedgerRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
}
