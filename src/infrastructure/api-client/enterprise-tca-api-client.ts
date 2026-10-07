import type { ScenarioInput7, ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { TcaEvaluationRecord } from '@/application/tca/ports/tca-evaluation-repository'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { enterpriseId, enterpriseCancellation } from './enterprise-path'
import { PlatformApiClient } from './platform-api-client'
export type EnterprisePostDownload = (
  path: string,
  body: unknown,
  signal?: AbortSignal,
) => Promise<ExportedFile>
export function enterpriseLeafPath(scope: EnterpriseScopeDto, family: string) {
  if (!['demo', 'customer'].includes(scope.dataMode) || !/^[a-z-]+$/.test(family))
    throw new TypeError('유효한 자료 범위가 필요합니다.')
  return `/api/organizations/${enterpriseId(scope.organizationId)}/enterprise/${family}`
}
/** 고정 서버 문서와 현재 접근 projection을 그대로 받습니다. 브라우저 계산으로 대체하지 않습니다. */
export class EnterpriseTcaApiClient {
  constructor(
    private readonly api: PlatformApiClient,
    private readonly postDownload?: EnterprisePostDownload,
  ) {}
  private check(scope: EnterpriseScopeDto, scenario: ScenarioInput7) {
    if (
      scenario.tca.organizationId !== scope.organizationId ||
      scenario.tca.dataMode !== scope.dataMode
    )
      throw new TypeError('TC 입력과 요청 범위가 다릅니다.')
  }
  async preview(
    scope: EnterpriseScopeDto,
    scenario: ScenarioInput7,
    signal?: AbortSignal,
  ): Promise<ResultDocument3> {
    this.check(scope, scenario)
    return this.api.request(`${enterpriseLeafPath(scope, 'tca-evaluations')}/preview`, {
      method: 'POST',
      body: { scenario },
      ...enterpriseCancellation(signal),
    })
  }
  async freeze(
    scope: EnterpriseScopeDto,
    input: { readonly scenario: ScenarioInput7; readonly previewFingerprint: string },
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<TcaEvaluationRecord> {
    this.check(scope, input.scenario)
    return this.api.request(enterpriseLeafPath(scope, 'tca-evaluations'), {
      method: 'POST',
      body: input,
      idempotencyKey,
      ...enterpriseCancellation(signal),
    })
  }
  read(scope: EnterpriseScopeDto, runId: string, signal?: AbortSignal): Promise<TcaEvaluationView> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'tca-evaluations')}/${enterpriseId(runId)}?dataMode=${scope.dataMode}`,
      enterpriseCancellation(signal),
    )
  }
  async exportCsv(
    scope: EnterpriseScopeDto,
    runId: string,
    expectedFingerprint: string,
    projection: 'full' | 'restricted',
    signal?: AbortSignal,
  ) {
    if (!this.postDownload) throw new Error('서버 CSV 다운로드 연결이 필요합니다.')
    return this.postDownload(
      `${enterpriseLeafPath(scope, 'tca-evaluations')}/${enterpriseId(runId)}/export`,
      { dataMode: scope.dataMode, expectedFingerprint, projection },
      signal,
    )
  }
}
