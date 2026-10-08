import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { WorkloadRegistration } from '@/domain/enterprise/workload-mapping'
import type { FixedLegacyReplaySource } from '../legacy-plan-replay'

/** 구형 실행 자체에는 mode가 없다. 모든 업무의 명시적 등록 proof로 조회 범위를 분류한다. */
export interface ClassifiedLegacyPlanSource extends FixedLegacyReplaySource {
  readonly scope: EnterpriseScope
  readonly classifications: readonly WorkloadRegistration[]
  readonly projectStatus: 'active' | 'archived'
  readonly scenarioStatus: 'active' | 'archived'
}
export interface LegacyPlanSourceReader {
  readRun(scope: EnterpriseScope, sourceRunId: string): Promise<ClassifiedLegacyPlanSource | null>
}
