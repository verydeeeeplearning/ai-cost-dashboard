import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  PresentationSeedReceipt,
  PresentationTarget,
  PresentationTargetView,
} from '../dtos/presentation-cases'

export interface PresentationCaseCatalog {
  get(
    input: EnterpriseScope & {
      readonly sessionId: string
      readonly datasetVersion: string
    },
  ): Promise<PresentationSeedReceipt | null>
}

export interface PresentationCaseAccess {
  requireRead(context: RequestContext, scope: EnterpriseScope): Promise<void>
}

/** 기존 유스케이스의 현재 권리·조직 검사와 고정 개정 조회를 사용합니다. */
export interface PresentationCaseTargetReader {
  readMany?(
    context: RequestContext,
    scope: EnterpriseScope,
    targets: readonly PresentationTarget[],
  ): Promise<readonly PromiseSettledResult<PresentationTargetView>[]>
  read(
    context: RequestContext,
    scope: EnterpriseScope,
    target: PresentationTarget,
  ): Promise<PresentationTargetView>
}
