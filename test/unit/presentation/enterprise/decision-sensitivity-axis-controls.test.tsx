import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DecisionSensitivityAxisControls } from '@/app/enterprise/decision-sensitivity-axis-controls'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'
import { uid } from '../../domain/enterprise/decision-fixtures'

async function setup() {
  const view = await decisionWorkspaceScreenFixture()
  const context = {
    ...view.context,
    evaluationFingerprint: view.basis.fingerprint,
    modelSourceManifestHash: 'a'.repeat(64),
  }
  const axis = {
    axis: 'wage_multiplier',
    label: '임금 배율',
    unit: '배',
    interpretation: 'scenario_range',
    reason: '같은 업무 시간에 적용하는 임금 가정입니다.',
    low: '0.8',
    base: '1',
    high: '1.2',
    validDomain: { min: '0', max: '2' },
    allowed: true,
    reasonCode: null,
  }
  const fixedPolicy = {
    evidenceRevisionId: uid(880),
    payloadHash: 'b'.repeat(64),
    sourceRevisionId: uid(881),
    sourceHash: 'c'.repeat(64),
    adoptedAt: '2026-10-12T00:00:00Z',
    document: { ...context },
  }
  const result = {
    format: 'ai-cost-dashboard/decision-sensitivity-axes',
    context,
    axes: [axis],
    scenarios: [],
    fixedPolicy,
    actions: {
      prepare: { allowed: false, reasonCode: null },
      enqueue: { allowed: true, reasonCode: null },
    },
    syntheticDependency: true,
  }
  return { view, context, axis, fixedPolicy, result }
}

it('서버의 범위를 읽고 회사 정책을 준비한 뒤 고정한 축만 분석에 전달합니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onStart = vi.fn()
  api.request = vi
    .fn()
    .mockResolvedValueOnce({
      ...f.result,
      fixedPolicy: null,
      actions: {
        prepare: { allowed: true, reasonCode: null },
        enqueue: { allowed: false, reasonCode: null },
      },
    })
    .mockResolvedValue(f.result)
  render(
    <DecisionSensitivityAxisControls
      api={api}
      view={f.view}
      canEvaluate
      onStart={onStart}
      onDenied={vi.fn()}
    />,
  )
  expect(api.request).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: '변화 가정 확인' }))
  expect(await screen.findByRole('table', { name: '고정할 시나리오 범위' })).toHaveTextContent(
    '0.8',
  )
  expect(screen.queryByRole('spinbutton')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: '회사 변화 가정 고정' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '선택한 변화 영향 분석' })).toBeEnabled(),
  )
  await userEvent.click(screen.getByRole('button', { name: '선택한 변화 영향 분석' }))
  expect(onStart).toHaveBeenCalledWith(f.result, 'wage_multiplier')
  expect(vi.mocked(api.request).mock.calls[1]![1]?.body).toMatchObject({
    modelSourceManifestHash: f.context.modelSourceManifestHash,
    caseRevisionId: f.context.caseRevisionId,
  })
})

it('현재 권리를 잃으면 이전 범위와 분석 명령을 지웁니다', async () => {
  const f = await setup(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onDenied = vi.fn()
  api.request = vi
    .fn()
    .mockResolvedValueOnce(f.result)
    .mockRejectedValueOnce(new PlatformApiError(403, { code: 'FORBIDDEN', message: '권한 회수' }))
  render(
    <DecisionSensitivityAxisControls
      api={api}
      view={f.view}
      canEvaluate
      onStart={vi.fn()}
      onDenied={onDenied}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '변화 가정 확인' }))
  await screen.findByRole('table', { name: '고정할 시나리오 범위' })
  await userEvent.click(screen.getByRole('button', { name: '변화 가정 확인' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('권한 회수')
  expect(screen.queryByRole('table')).toBeNull()
  expect(onDenied).toHaveBeenCalledOnce()
})
