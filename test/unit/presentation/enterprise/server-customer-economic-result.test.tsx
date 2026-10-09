import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ServerCustomerReviewMaterialsPanel } from '@/app/enterprise/server/server-customer-review-materials-panel'
import { EnterpriseCustomerReviewApiClient } from '@/infrastructure/api-client/enterprise-customer-review-api-client'
import { EnterpriseCustomerMaterialApiClient } from '@/infrastructure/api-client/enterprise-customer-material-api-client'
import { EnterpriseObservationApiClient } from '@/infrastructure/api-client/enterprise-observation-api-client'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
import type { CustomerReviewEvaluationLink } from '@/domain/enterprise/customer-review-materials'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import { economicRevision as revision } from '../../../support/enterprise-ui-economic'
vi.mock('@/app/enterprise/server/server-workspace-session', async (original) => ({
  ...(await original<typeof import('@/app/enterprise/server/server-workspace-session')>()),
  localSyntheticToken: async () => 'synthetic-component-token',
}))
vi.mock('@/app/enterprise/server/server-review-output-client', () => ({
  ServerReviewOutputPanel: ({ target }: { target: unknown }) => (
    <output data-testid="economic-report-target">{JSON.stringify(target)}</output>
  ),
}))
const org = revision.organizationId,
  id = '00000000-0000-4000-8000-000000000701',
  linkId = '00000000-0000-4000-8000-000000000702',
  materialId = '00000000-0000-4000-8000-000000000703'
const initial: EnterpriseCustomerReview = {
  organizationId: org,
  revisionNo: 1,
  parentRevisionId: null,
  createdAt: revision.createdAt,
  createdBy: revision.createdBy,
  payloadHash: revision.payloadHash,
  id,
  revisionId: materialId,
  schemaVersion: 1,
  dataMode: 'customer',
  status: 'connection_deferred',
  customerConnection: 'CUSTOMER-01~03',
  derivedFrom: { fixtureRevisionId: 'DEMO-OPS-MONTH-r1', relationship: 'audit_only' },
  internalValues: {},
  observations: [],
  publicReferences: [],
  requirements: [
    {
      key: 'quality',
      question: '성과 자료',
      ownerRole: 'review_owner',
      missingReason: '미입수',
      requiredFields: ['acceptedOutcomes'],
      fixed: null,
      disposition: 'required',
      status: 'missing',
    },
  ],
  syntheticDependency: false,
  resultState: 'not_evaluated',
}
const link: CustomerReviewEvaluationLink = {
  organizationId: org,
  dataMode: 'customer',
  format: 'ai-cost-dashboard/customer-review-evaluation-link',
  schemaVersion: 1,
  id: linkId,
  reviewId: id,
  reviewRevisionId: initial.revisionId,
  materialRevisionId: materialId,
  materialManifestHash: 'd'.repeat(64),
  run: {
    organizationId: org,
    dataMode: 'customer',
    runId: revision.id,
    evaluationKind: 'economic',
    format: 'ai-cost-dashboard/economic-evaluation',
    version: 1,
    engineVersion: 'enterprise-economic-1.0.0',
    serviceId: revision.serviceId,
    period: revision.document.period,
    inputHash: revision.document.inputHash,
    resultHash: revision.document.resultHash,
    materialRevisionId: materialId,
    materialManifestHash: 'd'.repeat(64),
    missingFields: ['quality.reviewMinutes'],
    remainingSyntheticDependencies: [materialId],
    syntheticDependency: true,
    resultState: 'partial',
    nextInput: ['quality.reviewMinutes'],
  },
  resultLabel: 'synthetic_dependent',
  approvalState: 'not_approved',
  customerConnection: 'CUSTOMER-01~05',
  createdAt: revision.createdAt,
  createdBy: revision.createdBy,
  payloadHash: 'e'.repeat(64),
}
const view: ObservationViewDto = {
  recordKind: 'economic_evaluation',
  revision,
  generation: 1,
  sourceMode: 'synthetic',
}
beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState({}, '', '/')
  sessionStorage.setItem('enterprise-server-ref:customerReview', id)
  sessionStorage.setItem(`enterprise-customer-material:${org}:${id}:evaluation`, linkId)
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            scenario: { tca: { organizationId: org } },
            customerMaterials: {
              serviceId: revision.serviceId,
              period: revision.document.period,
              candidates: [],
            },
          }),
          { status: 200 },
        ),
    ),
  )
  vi.spyOn(EnterpriseCustomerReviewApiClient.prototype, 'read').mockResolvedValue(initial)
  vi.spyOn(EnterpriseCustomerMaterialApiClient.prototype, 'readEvaluation').mockResolvedValue(link)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
describe('고객 자료 평가의 native Economic 조회 연결 · HTTP/DB는 mocked', () => {
  it('재방문은 customer 고정 run을 조회하고 현재 read 403 뒤 보호 결과·보고 대상을 지우며 재조회로만 복원한다', async () => {
    const read = vi
        .spyOn(EnterpriseObservationApiClient.prototype, 'readEconomic')
        .mockResolvedValue(view),
      user = userEvent.setup()
    render(<ServerCustomerReviewMaterialsPanel />)
    await screen.findByTestId('server-native-economic')
    expect(read.mock.calls[0]?.slice(0, 2)).toEqual([
      { organizationId: org, dataMode: 'customer' },
      revision.id,
    ])
    expect(screen.getByTestId('server-native-economic')).toHaveTextContent('알려진 부분 10 USD')
    const target = JSON.parse(screen.getByTestId('economic-report-target').textContent!)
    expect(target).toMatchObject({
      scope: { organizationId: org, dataMode: 'customer' },
      kind: 'economic',
      runId: revision.id,
      expectedFingerprint: revision.payloadHash,
    })
    read.mockRejectedValueOnce(new PlatformApiError(403, { code: 'FORBIDDEN' }))
    await user.click(screen.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회' }))
    await screen.findByRole('alert')
    expect(screen.queryByTestId('server-native-economic')).not.toBeInTheDocument()
    expect(screen.queryByTestId('economic-report-target')).not.toBeInTheDocument()
    expect(screen.queryByTestId('customer-evaluation-fixed')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회' }))
    await screen.findByTestId('server-native-economic')
    expect(
      JSON.parse(screen.getByTestId('economic-report-target').textContent!).expectedFingerprint,
    ).toBe(revision.payloadHash)
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3))
  })
  it.each(['resultHash', 'serviceId', 'period'] as const)(
    '고정 link와 %s가 다른 결과를 현재 결과나 보고 대상으로 표시하지 않는다',
    async (field) => {
      const wrong =
        field === 'resultHash'
          ? { ...revision, document: { ...revision.document, resultHash: 'f'.repeat(64) } }
          : field === 'serviceId'
            ? { ...revision, serviceId: materialId }
            : {
                ...revision,
                document: {
                  ...revision.document,
                  period: { ...revision.document.period, end: '2026-10-09T00:00:00Z' },
                },
              }
      vi.spyOn(EnterpriseObservationApiClient.prototype, 'readEconomic').mockResolvedValue({
        ...view,
        revision: wrong,
      })
      render(<ServerCustomerReviewMaterialsPanel />)
      expect(await screen.findByRole('alert')).toHaveTextContent('계보가 다릅니다')
      expect(screen.queryByTestId('server-native-economic')).not.toBeInTheDocument()
      expect(screen.queryByTestId('economic-report-target')).not.toBeInTheDocument()
    },
  )
})
