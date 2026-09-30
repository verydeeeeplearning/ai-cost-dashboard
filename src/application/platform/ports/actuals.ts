import type {
  ActualConversion,
  ActualCostLine,
  ActualCostScope,
  ActualCoverage,
  ActualPeriod,
} from '@/domain/platform/billing/budget-actuals'
import type { ActualCostKind } from '@/domain/platform/billing/actual-record'
import type {
  MappingDimensionType,
  ProjectMappingRule,
} from '@/domain/platform/billing/project-mapping'

/** 저장한 외부 차원 매핑이다. version은 조직의 매핑 개정 번호다. */
export interface ProjectMappingRecord extends ProjectMappingRule {
  readonly organizationId: string
  readonly version: number
  readonly createdBy: string
  readonly createdAt: Date
}

/** 현재 실적에는 있지만 어느 프로젝트에도 매핑하지 않은 외부 차원과 비용 종류·통화별 금액이다. */
export interface UnmappedDimension {
  readonly provider: string
  readonly externalAccountId: string
  readonly dimensionType: MappingDimensionType
  readonly dimensionId: string
  readonly costs: readonly {
    readonly costKind: ActualCostKind
    readonly currency: string
    readonly amount: string
  }[]
}

/**
 * 예산 금액과 환산의 고정 정책이다. budgetAmounts는 승인 예산의 계산 통화 금액(calculation)과 표시 통화 금액(display) 중
 * 비교에 사용할 금액이고, rate는 실적 통화를 예산 통화로 바꾸는 고정 환율이다.
 */
export interface ActualConversionPolicy {
  readonly budgetAmounts: 'calculation' | 'display'
  readonly rate: (ActualConversion & { readonly asOf: string }) | null
}

/** 승인 예산의 기간과 달력 날짜의 대응이다. 저장한 뒤 바꾸지 않는다. */
export interface PeriodMappingRecord {
  readonly id: string
  readonly organizationId: string
  readonly projectId: string
  readonly baselineId: string
  readonly periods: readonly ActualPeriod[]
  readonly costScope: ActualCostScope
  readonly conversionPolicy: ActualConversionPolicy
  readonly contentHash: string
  readonly createdBy: string
  readonly createdAt: Date
  readonly requestId: string
}

/** 프로젝트 배분·기간 대응·예산 대비 실적의 저장소다. 모든 조회는 조직 ID로 범위를 제한한다. */
export interface ActualsRepository {
  /**
   * 현재 트랜잭션을 읽기 전용 스냅숏(REPEATABLE READ)으로 바꾼다. 트랜잭션의 첫 조회보다 먼저 호출해야 하며, 예산 대비
   * 실적이 매핑·포인터·행을 같은 시점에서 읽게 한다.
   */
  useReadSnapshot(): Promise<void>
  /** 조직의 모든 매핑이다. 개정 번호의 내림차순이다. */
  listMappings(organizationId: string): Promise<readonly ProjectMappingRecord[]>
  /** 조직의 마지막 매핑 개정 번호다. 매핑이 없으면 0이다. */
  mappingVersion(organizationId: string): Promise<number>
  insertMapping(record: ProjectMappingRecord): Promise<void>
  /** 종료일이 없는 매핑의 종료일을 한 번 채운다. */
  closeMapping(organizationId: string, id: string, validUntil: string): Promise<void>
  /** 현재 비용 실적에서 매핑이 없는 외부 차원이다. 금액이 큰 차원부터 limit개를 반환한다. */
  listUnmappedDimensions(
    organizationId: string,
    limit: number,
  ): Promise<readonly UnmappedDimension[]>
  insertPeriodMapping(record: PeriodMappingRecord): Promise<void>
  findPeriodMapping(
    organizationId: string,
    projectId: string,
    id: string,
  ): Promise<PeriodMappingRecord | null>
  /** 프로젝트의 기간 대응이다. 최근에 만든 대응부터 반환한다. */
  listPeriodMappings(
    organizationId: string,
    projectId: string,
    baselineId: string | null,
  ): Promise<readonly PeriodMappingRecord[]>
  /** 비용 종류의 현재 포인터 중 [start, end)와 겹치는 범위다. */
  listCostCoverage(
    organizationId: string,
    costKind: ActualCostKind,
    start: string,
    end: string,
  ): Promise<readonly ActualCoverage[]>
  /**
   * 현재 포인터가 가리키는 배치에서 확정에 포함한 비용 행을 합산한다. 행의 시작일이 포인터 범위 안에 있어야 하므로, 대체된
   * 배치의 행을 함께 합산하지 않는다.
   */
  listCostLines(
    organizationId: string,
    costKind: ActualCostKind,
    start: string,
    end: string,
  ): Promise<readonly ActualCostLine[]>
}
