import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFollowupSample } from '../dtos/decision-followup-sample'
import type { DecisionMonitorContinuity } from '@/domain/enterprise/decision-monitor-continuity'
import type {
  DecisionMonitorCapture,
  DecisionMonitorSavedState,
  DecisionMonitorSpecification,
} from '../dtos/decision-monitor-samples'

export interface DecisionMonitorSampleTransaction {
  assessContinuity?(
    scope: EnterpriseScope,
    sample: DecisionFollowupSample,
    normalSince: string,
  ): Promise<DecisionMonitorContinuity>
  /** 현재 monitor head·권한과 sample 원천의 read/process·retention을 재검사하고 쓰기 경쟁을 잠급니다. */
  requireCurrentProcessing(
    context: RequestContext,
    scope: EnterpriseScope,
    monitorId: string,
    sample?: DecisionFollowupSample,
  ): Promise<void>
  readMonitor(
    scope: EnterpriseScope,
    monitorId: string,
  ): Promise<DecisionMonitorSpecification | null>
  /** 고정 comparison hash·실행 정정/롤백·현재 원천 권리·retention과 지표 적합성을 검증합니다. 새 산술이나 latest 대체는 하지 않습니다. */
  readSample(
    context: RequestContext,
    scope: EnterpriseScope,
    input: { readonly comparisonId: string; readonly metric: string },
  ): Promise<DecisionFollowupSample>
  hasEconomicSample(
    scope: EnterpriseScope,
    monitorId: string,
    policyHash: string,
    economicSampleKey: string,
  ): Promise<boolean>
  /** 기존 발생에 연결된 모든 prior 원천의 현재 process 권리도 검사합니다. */
  readState(
    context: RequestContext,
    scope: EnterpriseScope,
    bundleKey: string,
  ): Promise<DecisionMonitorSavedState | null>
  /** 경제 sample unique receipt·typed 원천 binding·workflow CAS·발생 상태·감사를 같은 transaction에 저장합니다. */
  append(capture: DecisionMonitorCapture): Promise<void>
}
export interface DecisionMonitorSampleUnitOfWork {
  writeSnapshot<T>(work: (tx: DecisionMonitorSampleTransaction) => Promise<T>): Promise<T>
}
