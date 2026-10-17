import type { ResourcePoolRepository } from './resource-pool-repository'
import type { ResourceAllocationRepository } from './resource-allocation-repository'
import type { CommercialContractRepository } from './commercial-contract-repository'
import type { PortfolioRepository } from './portfolio-repository'
import type { PortfolioBudgetLinkRepository } from './portfolio-budget-link-repository'
import type { ProjectBaselineMappingRepository } from './project-baseline-mapping-repository'
import type { InvestmentPlanRepository } from './investment-plan-repository'

/** 읽기는 변경·행 잠금을 노출하지 않고 고정된 조직·자료 범위를 받는다. */
export interface EnterpriseInvestmentReadPorts {
  readonly investmentPlans: Pick<
    InvestmentPlanRepository,
    | 'getCapitalPlan'
    | 'getConsumption'
    | 'getCapitalRevision'
    | 'getCapitalRevisionForProcessing'
    | 'getConsumptionRevision'
  >
  readonly resources: Pick<
    ResourcePoolRepository,
    'getById' | 'getRevision' | 'getUsageRevision' | 'getUsageSource' | 'getContractRevision'
  >
  readonly allocations: Pick<ResourceAllocationRepository, 'getAllocationRevision'>
  readonly commercialContracts: Pick<CommercialContractRepository, 'getById' | 'getRevision'>
  readonly portfolios: Pick<
    PortfolioRepository,
    | 'getCurrentDecision'
    | 'getDecision'
    | 'getAuthorization'
    | 'getCurrentAuthorization'
    | 'getById'
    | 'getRevision'
    | 'getEvaluation'
    | 'listEvaluations'
  >
  readonly budgetLinks: Pick<
    PortfolioBudgetLinkRepository,
    | 'listAllocationPayments'
    | 'readFixedApprovedBaseline'
    | 'listAuthorizationLinks'
    | 'listCurrentProjectBaselines'
  >
  readonly baselineMappings: Pick<
    ProjectBaselineMappingRepository,
    'getMappingRevision' | 'readMappingEvidenceTargets'
  >
}

export interface EnterpriseInvestmentWritePorts {
  readonly investmentPlans: InvestmentPlanRepository
  readonly resources: ResourcePoolRepository
  readonly allocations: ResourceAllocationRepository
  readonly commercialContracts: CommercialContractRepository
  readonly portfolios: PortfolioRepository
  readonly budgetLinks: PortfolioBudgetLinkRepository
  readonly baselineMappings: ProjectBaselineMappingRepository
}
