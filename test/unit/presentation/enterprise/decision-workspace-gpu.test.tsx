import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DecisionWorkspaceGpu } from '@/app/enterprise/decision-workspace-gpu'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'

async function setup() {
  const original = await decisionWorkspaceScreenFixture(),
    candidate = original.decisionCase.alternatives[1]!
  const view = {
    ...original,
    decisionCase: {
      ...original.decisionCase,
      alternatives: [
        original.decisionCase.alternatives[0]!,
        { ...candidate, changeType: 'managed' as const, name: '클라우드 GPU 임대' },
      ],
    },
  }
  const selection = {
    organizationId: view.context.organizationId,
    dataMode: view.context.dataMode,
    caseId: view.context.caseId,
    evaluationRunId: view.context.evaluationRunId,
    evaluationFingerprint: view.basis.fingerprint,
    alternativeRevisionId: candidate.id,
  }
  const profile = {
    id: 'company-p5-eight',
    title: '클라우드 GPU 1대 운영',
    hosting: 'cloud_rental',
    provider: 'AWS',
    instanceType: 'p5.48xlarge',
    gpusPerInstance: 8,
    period: view.decisionCase.revision.period,
    instanceCount: '1',
    billedHoursPerInstance: '720',
    billingUnit: 'instance_hour',
    electricityPricing: 'not_separately_priced',
    reference: {
      revisionId: 'public-gpu',
      itemId: 'aws-sku',
      normalizedHash: 'a'.repeat(64),
      sourceLocation: 'https://pricing.us-east-1.amazonaws.com/',
      rawBytesHash: 'b'.repeat(64),
      publishedAt: '2026-10-09T00:00:00Z',
      retrievedAt: '2026-10-12T00:00:00Z',
    },
    available: true,
    reasonCode: null,
    cost: {
      status: 'unknown',
      reasonCode: 'PARTIAL',
      missingFields: ['other_costs'],
      knownPartial: { amount: '1000000', currency: 'KRW' },
    },
    assumptions: ['인스턴스 시간 기준의 합성 사용 계획입니다.'],
    syntheticDependency: true,
  }
  const preview = {
    ...selection,
    candidates: [profile],
    reasonCode: null,
    selection: 'server_profile_candidates',
    currentCustomerPriceConfirmed: false,
    measuredCapacityConfirmed: false,
    syntheticDependency: true,
  }
  return { view, selection, profile, preview }
}

it('클라우드 대안이 없으면 회사 설정으로 별도 대안을 준비하고 기존 자체 설비를 바꾸지 않습니다', async () => {
  const view = await decisionWorkspaceScreenFixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    saved = vi.fn()
  api.request = vi.fn().mockResolvedValue({
    organizationId: view.context.organizationId,
    dataMode: 'demo',
    caseId: view.context.caseId,
    evaluationRunId: '00000000-0000-4000-8000-000000023456',
    evaluationFingerprint: 'b'.repeat(64),
    caseRevisionId: '00000000-0000-4000-8000-000000023457',
    alternativeRevisionId: '00000000-0000-4000-8000-000000023458',
    policyVersion: 'synthetic-company-cloud-gpu/1',
    syntheticDependency: true,
  })
  render(
    <DecisionWorkspaceGpu
      api={api}
      view={view}
      canEvaluate
      onEvaluation={saved}
      onDenied={vi.fn()}
    />,
  )
  expect(api.request).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: '회사 클라우드 대안 준비' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith('00000000-0000-4000-8000-000000023456'))
  expect(vi.mocked(api.request).mock.calls[0]![1]?.body).toEqual({
    dataMode: 'demo',
    evaluationFingerprint: view.basis.fingerprint,
  })
})

it('서버가 제시한 클라우드 설정만 저장하고 인스턴스 시간을 GPU 시간으로 바꾸지 않습니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null }),
    saved = vi.fn()
  api.request = vi
    .fn()
    .mockResolvedValueOnce(f.preview)
    .mockResolvedValueOnce({
      ...f.selection,
      profileCandidateId: f.profile.id,
      profile: f.profile,
      workflowEvaluationRunId: '00000000-0000-4000-8000-000000023456',
      workflowFingerprint: 'c'.repeat(64),
      syntheticDependency: true,
    })
  render(
    <DecisionWorkspaceGpu
      api={api}
      view={f.view}
      canEvaluate
      onEvaluation={saved}
      onDenied={vi.fn()}
    />,
  )
  expect(screen.getByRole('button', { name: 'GPU 설정으로 새 평가' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: '클라우드 GPU 비용 검토' }))
  expect(await screen.findByText(/인스턴스당 GPU 8개/)).toHaveTextContent('대당 720시간')
  expect(screen.queryByRole('textbox')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'GPU 설정으로 새 평가' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith('00000000-0000-4000-8000-000000023456'))
  expect(vi.mocked(api.request).mock.calls[1]![1]?.body).toEqual({
    dataMode: 'demo',
    evaluationFingerprint: f.selection.evaluationFingerprint,
    alternativeRevisionId: f.selection.alternativeRevisionId,
    profileCandidateId: f.profile.id,
  })
})

it('후보를 표시한 뒤 현재 권리를 잃으면 이전 공개 금액을 지웁니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null }),
    denied = vi.fn()
  api.request = vi
    .fn()
    .mockResolvedValueOnce(f.preview)
    .mockRejectedValueOnce(new PlatformApiError(403, { code: 'FORBIDDEN', message: '권한 회수' }))
  render(
    <DecisionWorkspaceGpu
      api={api}
      view={f.view}
      canEvaluate
      onEvaluation={vi.fn()}
      onDenied={denied}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '클라우드 GPU 비용 검토' }))
  await screen.findByText(/인스턴스당 GPU 8개/)
  await userEvent.click(screen.getByRole('button', { name: '클라우드 GPU 비용 검토' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('권한 회수')
  expect(screen.queryByText(/인스턴스당 GPU 8개/)).toBeNull()
  expect(denied).toHaveBeenCalledOnce()
})

it('기존 관리형 대안이 있어도 회사 GPU 대안은 별도로 준비할 수 있습니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null }),
    saved = vi.fn()
  api.request = vi.fn().mockResolvedValue({
    ...f.selection,
    evaluationRunId: '00000000-0000-4000-8000-000000023456',
    evaluationFingerprint: 'd'.repeat(64),
    caseRevisionId: '00000000-0000-4000-8000-000000023457',
    alternativeRevisionId: '00000000-0000-4000-8000-000000023458',
    policyVersion: 'synthetic-company-cloud-gpu/1',
    syntheticDependency: true,
  })
  render(
    <DecisionWorkspaceGpu
      api={api}
      view={f.view}
      canEvaluate
      onEvaluation={saved}
      onDenied={vi.fn()}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '회사 클라우드 대안 준비' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith('00000000-0000-4000-8000-000000023456'))
  expect(vi.mocked(api.request).mock.calls[0]![1]?.body).toEqual({
    dataMode: 'demo',
    evaluationFingerprint: f.view.basis.fingerprint,
  })
})

it('회사 대안을 준비한 뒤 기존 관리형 대안보다 고정 회사 GPU 대안을 먼저 표시합니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null }),
    companyId = '00000000-0000-4000-8000-000000023458'
  const view = {
    ...f.view,
    decisionCase: {
      ...f.view.decisionCase,
      alternatives: [
        ...f.view.decisionCase.alternatives,
        {
          ...f.view.decisionCase.alternatives[1]!,
          id: companyId,
          assumptions: [
            { field: 'company_cloud_gpu_policy', statement: 'synthetic-company-cloud-gpu/1' },
          ],
        },
      ],
    },
  }
  render(
    <DecisionWorkspaceGpu
      api={api}
      view={view}
      canEvaluate
      onEvaluation={vi.fn()}
      onDenied={vi.fn()}
    />,
  )
  expect(screen.getByLabelText('클라우드 대안')).toHaveValue(companyId)
  expect(screen.queryByRole('button', { name: '회사 클라우드 대안 준비' })).toBeNull()
})

it('새 평가에 이미 고정한 GPU 설정은 읽기용으로 복원하고 추가 저장을 허용하지 않습니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null })
  const tcaInput = {
    alternativeRevisionId: f.selection.alternativeRevisionId,
    runId: '00000000-0000-4000-8000-000000023456',
    fingerprint: 'a'.repeat(64),
    inputHash: 'b'.repeat(64),
    resultHash: 'c'.repeat(64),
    engineVersion: 'synthetic-ui-tca-fixture',
    engineArtifactHash: 'd'.repeat(64),
    policyVersion: 'synthetic-ui-policy',
    boundaryRevisionId: '00000000-0000-4000-8000-000000023457',
    boundaryHash: 'e'.repeat(64),
  }
  const view = {
    ...f.view,
    table: f.view.table.map((point) =>
      point.alternativeRevisionId === f.selection.alternativeRevisionId
        ? { ...point, tcaInputs: [tcaInput] }
        : point,
    ),
  }
  api.request = vi.fn().mockResolvedValue({
    ...f.preview,
    candidates: [
      { ...f.profile, available: false, reasonCode: 'EXISTING_COSTS_REQUIRE_COMBINED_LEDGER' },
    ],
  })
  render(
    <DecisionWorkspaceGpu
      api={api}
      view={view}
      canEvaluate
      onEvaluation={vi.fn()}
      onDenied={vi.fn()}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '클라우드 GPU 비용 검토' }))
  expect(await screen.findByText(/인스턴스당 GPU 8개/)).toHaveTextContent('대당 720시간')
  expect(screen.getByRole('combobox', { name: '회사 GPU 설정' })).toHaveValue(f.profile.id)
  expect(screen.getByRole('combobox', { name: '회사 GPU 설정' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'GPU 설정으로 새 평가' })).toBeDisabled()
})

it('공개 GPU 임대를 자체 설비로 바꾼 응답은 저장 후보로 표시하지 않습니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi
    .fn()
    .mockResolvedValue({ ...f.preview, candidates: [{ ...f.profile, hosting: 'self_hosted' }] })
  render(
    <DecisionWorkspaceGpu
      api={api}
      view={f.view}
      canEvaluate
      onEvaluation={vi.fn()}
      onDenied={vi.fn()}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '클라우드 GPU 비용 검토' }))
  await screen.findByRole('alert')
  expect(screen.getByRole('button', { name: 'GPU 설정으로 새 평가' })).toBeDisabled()
})

it('GPU 평가 저장 중 화면을 떠나면 늦은 결과로 다른 화면을 이동하지 않습니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onEvaluation = vi.fn(),
    onDenied = vi.fn()
  let finish!: (value: unknown) => void
  api.request = vi
    .fn()
    .mockResolvedValueOnce(f.preview)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
  const ui = render(
    <DecisionWorkspaceGpu
      api={api}
      view={f.view}
      canEvaluate
      onEvaluation={onEvaluation}
      onDenied={onDenied}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '클라우드 GPU 비용 검토' }))
  await screen.findByText(/인스턴스당 GPU 8개/)
  await userEvent.click(screen.getByRole('button', { name: 'GPU 설정으로 새 평가' }))
  ui.unmount()
  expect(vi.mocked(api.request).mock.calls[1]![1]?.signal?.aborted).toBe(true)
  finish({
    ...f.selection,
    profileCandidateId: f.profile.id,
    profile: f.profile,
    workflowEvaluationRunId: '00000000-0000-4000-8000-000000023456',
    workflowFingerprint: 'c'.repeat(64),
    syntheticDependency: true,
  })
  await Promise.resolve()
  expect(onEvaluation).not.toHaveBeenCalled()
  expect(onDenied).not.toHaveBeenCalled()
})
