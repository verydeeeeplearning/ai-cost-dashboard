import type { EnterpriseApplicabilityTarget } from '@/domain/enterprise/evidence-source'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  BudgetCommitmentLink,
  FixedProjectBaselineRef,
  AllocationCashPayment,
} from '@/domain/enterprise/budget-commitment-link'
import type { PortfolioAuthorizationRecord } from '@/domain/enterprise/portfolio-authorization'
import type { ProjectBaselineMappingRevision } from '@/domain/enterprise/project-baseline-mapping'

export interface CurrentProjectBaselineOption {
  readonly projectId: string
  readonly projectName: string
  readonly baselineId: string
  readonly mapping: ProjectBaselineMappingRevision | null
  readonly baseline: FixedProjectBaselineRef | null
  readonly evidenceTargets: readonly EnterpriseApplicabilityTarget[]
}

/** 저장 payload를 확장하지 않는 조회 projection이다. ID는 링크 행의 고정 FK에서 읽는다. */
export interface PortfolioBudgetLinkReadRow extends BudgetCommitmentLink {
  readonly baselineMappingRevisionId: string | null
  readonly baselineMappingEvidenceTargets: readonly {
    readonly evidenceRevisionId: string
    readonly applicabilityRevisionId: string
    readonly target: EnterpriseApplicabilityTarget
  }[]
}

/** 두 잠금과 링크 CAS·감사·멱등 완료를 같은 write transaction에서 실행해야 합니다. */
export interface PortfolioBudgetLinkRepository {
  listCurrentProjectBaselines?(
    scope: EnterpriseScope,
  ): Promise<readonly CurrentProjectBaselineOption[]>
  /** 제품의 지급 기록 참조입니다. 외부 계정의 지급을 실행하지 않습니다. */
  appendAllocationPayment(
    scope: EnterpriseScope,
    input: {
      readonly allocationId: string
      readonly contractRevisionId: string
      readonly cashEventId: string
    },
  ): Promise<void>
  listAllocationPayments(
    scope: EnterpriseScope,
    authorizationId: string,
  ): Promise<readonly AllocationCashPayment[]>
  lockCurrentAuthorization(
    scope: EnterpriseScope,
    portfolioId: string,
  ): Promise<PortfolioAuthorizationRecord | null>
  lockCurrentAllocationLink(
    scope: EnterpriseScope,
    allocationId: string,
  ): Promise<BudgetCommitmentLink | null>
  readFixedApprovedBaseline(
    scope: EnterpriseScope,
    baselineId: string,
  ): Promise<FixedProjectBaselineRef | null>
  /** 기존 budget 승인과 같은 프로젝트 잠금을 사용해 현재 승인 여부의 경쟁을 차단합니다. */
  lockCurrentApprovedBaseline(
    scope: EnterpriseScope,
    projectId: string,
  ): Promise<FixedProjectBaselineRef | null>
  listAuthorizationLinks(
    scope: EnterpriseScope,
    authorizationId: string,
  ): Promise<readonly PortfolioBudgetLinkReadRow[]>
  /** 현재 승인/링크와 한도 합계를 잠금 상태에서 재검사하며 실패하면 어떤 링크도 저장하지 않습니다. */
  replaceCurrentLink(
    scope: EnterpriseScope,
    input: {
      readonly expectedAuthorizationId: string
      readonly expectedMappingRevisionId?: string | null
      readonly expectedCurrentLinkId: string | null
      readonly next: BudgetCommitmentLink
      readonly superseded: BudgetCommitmentLink | null
    },
  ): Promise<boolean>
  /** 기존 배정의 CAS·새 자식 head 추가·총액 보존을 한 transaction에서 검사합니다. */
  splitCurrentAllocation(
    scope: EnterpriseScope,
    input: {
      readonly expectedAuthorizationId: string
      readonly expectedCurrentLinkId: string
      readonly superseded: BudgetCommitmentLink
      readonly next: readonly BudgetCommitmentLink[]
    },
  ): Promise<boolean>
}
