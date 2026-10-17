import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DecisionFollowupClient } from '@/app/enterprise/decision-followup-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionFollowupUiFixture } from '../../../support/decision-followup-ui'
import { DecisionSyntheticSync } from '@/app/enterprise/decision-synthetic-sync'
import { SyntheticCompanyApiClient } from '@/infrastructure/api-client/synthetic-company-api-client'

it('새로 고정한 합성 사용료 계획은 부분 범위와 선언·채택일을 표시하고 재조회 시 지웁니다', async () => {
  const view = {
    ...(await decisionFollowupUiFixture()),
    syntheticSyncProfileKey: 'company/customer-support/1',
  }
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn(async (_path, options) =>
    options?.method === 'POST'
      ? {
          status: 'synchronized',
          sourceRefresh: 'received_facts_only',
          collectedAt: '2026-10-08T10:00:00.000Z',
          syntheticDependency: true,
          acceptedFactIds: [],
          executions: [],
          settings: {
            settings: {
              ...options.body,
              organizationId: view.organizationId,
              preparedAt: '2026-10-12T00:00:00.000Z',
              profile: {
                usagePlan: {
                  policyVersion: 'synthetic-company-usage-plan/1',
                  declaredAt: '2026-03-01T00:00:00.000Z',
                  currency: 'USD',
                  monthlyAmount: '1200',
                  partialScope: 'model_api_usage_only',
                },
              },
            },
          },
        }
      : view,
  ) as typeof api.request
  render(
    <DecisionFollowupClient
      api={api}
      scope={view}
      caseId={view.caseId}
      decisionRecordId={view.selection.id}
      identityKey="usage-plan"
    />,
  )
  await userEvent.click(await screen.findByRole('button', { name: '합성 연동 자료 새로고침' }))
  expect(await screen.findByText(/월 API 사용료 계획 1,200 USD/)).toHaveTextContent(
    '선언일 2026-03-01 · 채택일 2026-10-12',
  )
  expect(screen.getByText(/월 API 사용료 계획/)).toHaveTextContent('사용료만 비교하는 합성 가정')
  expect(screen.getByText(/월 API 사용료 계획/)).toHaveTextContent(
    '이미 받은 합성 자료로 비교를 갱신했습니다.',
  )
  expect(screen.getByText(/월 API 사용료 계획/)).toHaveTextContent('원천 확인 기록 2026-10-08')
  expect(screen.queryByText(/원천을 새로 수집했습니다/)).toBeNull()
  vi.mocked(api.request).mockRejectedValueOnce(
    new PlatformApiError(403, { code: 'FORBIDDEN', message: '권한 회수' }),
  )
  await userEvent.click(screen.getByRole('button', { name: '현재 권한으로 다시 조회' }))
  expect(screen.queryByText(/월 API 사용료 계획/)).toBeNull()
  expect(await screen.findByRole('alert')).toHaveTextContent('권한 회수')
})

it('합성 갱신은 수치 입력 없이 고정 선택만 전송하고 관측 대기를 완료 성과로 표시하지 않습니다', async () => {
  const view = {
    ...(await decisionFollowupUiFixture()),
    syntheticSyncProfileKey: 'company/customer-support/1',
  }
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn(async (path, options) => {
    if (options?.method === 'POST')
      return {
        status: 'prepared_waiting_for_observation',
        sourceRefresh: 'source_refreshed',
        collectedAt: '2026-10-12T00:00:00.000Z',
        syntheticDependency: true,
        acceptedFactIds: [],
        executions: [],
        settings: { settings: { ...options.body, organizationId: view.organizationId } },
      }
    return view
  }) as typeof api.request
  render(
    <DecisionFollowupClient
      api={api}
      scope={view}
      caseId={view.caseId}
      decisionRecordId={view.selection.id}
      identityKey="session"
    />,
  )
  await userEvent.click(await screen.findByRole('button', { name: '합성 연동 자료 새로고침' }))
  await waitFor(() =>
    expect(api.request).toHaveBeenCalledWith(
      expect.stringContaining('/synthetic-company-settings/sync'),
      expect.objectContaining({
        method: 'POST',
        body: {
          dataMode: 'demo',
          caseId: view.caseId,
          decisionRecordId: view.selection.id,
          evaluationRunId: view.selection.evaluationRunId,
          evaluationFingerprint: view.evaluationFingerprint,
          alternativeRevisionId: view.selection.selectedAlternativeRevisionId,
          profileKey: view.syntheticSyncProfileKey,
        },
      }),
    ),
  )
  expect(
    await screen.findByText(/합성 연동 설정을 준비했습니다. 실제 관측 자료의 도착을 기다립니다./),
  ).toBeInTheDocument()
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('다른 선택으로 이동한 뒤 도착한 갱신 응답은 새 화면에 반영하지 않습니다', async () => {
  const view = await decisionFollowupUiFixture(),
    platform = new PlatformApiClient({ getToken: async () => null })
  let resolve!: (value: unknown) => void
  platform.request = vi.fn(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  ) as typeof platform.request
  const saved = vi.fn(),
    failure = vi.fn()
  const rendered = render(
    <DecisionSyntheticSync
      api={new SyntheticCompanyApiClient(platform)}
      input={{
        organizationId: view.organizationId,
        dataMode: 'demo',
        caseId: view.caseId,
        decisionRecordId: view.selection.id,
        evaluationRunId: view.selection.evaluationRunId,
        evaluationFingerprint: view.evaluationFingerprint,
        alternativeRevisionId: view.selection.selectedAlternativeRevisionId!,
        profileKey: 'company/customer-support/1',
      }}
      onSaved={saved}
      onFailure={failure}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '합성 연동 자료 새로고침' }))
  const options = vi.mocked(platform.request).mock.calls[0]![1]!
  rendered.unmount()
  expect(options.signal?.aborted).toBe(true)
  resolve({ status: 'synchronized' })
  await Promise.resolve()
  expect(saved).not.toHaveBeenCalled()
  expect(failure).not.toHaveBeenCalled()
})

it('갱신 중 권한 회수는 이전 성과와 성공 문구를 지웁니다', async () => {
  const view = {
    ...(await decisionFollowupUiFixture()),
    syntheticSyncProfileKey: 'company/customer-support/1',
  }
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi
    .fn()
    .mockResolvedValueOnce(view)
    .mockRejectedValueOnce(new PlatformApiError(403, { code: 'FORBIDDEN', message: '권한 회수' }))
  render(
    <DecisionFollowupClient
      api={api}
      scope={view}
      caseId={view.caseId}
      decisionRecordId={view.selection.id}
      identityKey="session"
    />,
  )
  await userEvent.click(await screen.findByRole('button', { name: '합성 연동 자료 새로고침' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('권한 회수')
  expect(screen.queryByRole('table', { name: '결정 이후의 진행 단계' })).toBeNull()
})
