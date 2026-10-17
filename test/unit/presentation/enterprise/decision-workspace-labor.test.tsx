import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DecisionWorkspaceLabor } from '@/app/enterprise/decision-workspace-labor'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'
const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } })
async function setup(failures: number[] = [], fixedHash = 'b'.repeat(64), multiRole = false) {
  const view = await decisionWorkspaceScreenFixture()
  const alternative = view.decisionCase.alternatives.find(
    (a) => a.id !== view.decisionCase.revision.baselineAlternativeRevisionId,
  )!
  const selection = {
    scope: { organizationId: view.context.organizationId, dataMode: view.context.dataMode },
    caseId: view.context.caseId,
    caseRevisionId: view.context.caseRevisionId,
    evaluationRunId: view.context.evaluationRunId,
    alternatives: [],
    fxRevisionId: null,
    temporalPolicy: 'snapshot_reference',
    demandDomain: { min: '1', max: '10' },
    demandMultiplier: '1',
  }
  const options = {
    format: 'ai-cost-dashboard/decision-labor-options',
    context: view.context,
    selection,
    reasonCodes: [],
    alternatives: [
      {
        alternativeRevisionId: alternative.id,
        name: alternative.name,
        isBaseline: false,
        roleId: multiRole ? null : '검토 담당',
        ...(multiRole
          ? {
              roles: [
                { roleId: 'reviewer', phases: ['review'] },
                { roleId: 'operator', phases: ['accepted_adjustment', 'fallback', 'operations'] },
              ],
              rolePhaseBinding: {
                organizationId: view.context.organizationId,
                dataMode: view.context.dataMode,
                serviceId: '10000000-0000-4000-8000-000000000091',
                period: view.decisionCase.revision.period,
                operatingRevisionId: '10000000-0000-4000-8000-000000000092',
                operatingHash: 'a'.repeat(64),
                phases: [
                  { phase: 'review', roleId: 'reviewer' },
                  { phase: 'accepted_adjustment', roleId: 'operator' },
                  { phase: 'fallback', roleId: 'operator' },
                  { phase: 'operations', roleId: 'operator' },
                ],
                syntheticDependency: true,
                sourcePin: {
                  id: '10000000-0000-4000-8000-000000000093',
                  payloadHash: 'b'.repeat(64),
                },
              },
            }
          : {}),
      },
    ],
    references: [
      {
        reference: { revisionId: 'moel', itemId: 'national', normalizedHash: 'a'.repeat(64) },
        population: { occupation: 'all', industry: 'all', companySize: 'all', region: 'national' },
        publisher: '고용노동부',
        workerPopulation: '상용근로자와 임시일용근로자의 가중평균; 기타종사자 제외',
        sourceLocation: 'https://www.moel.go.kr/',
        periodLabel: '2025년',
        monthlyWage: '4205000',
        monthlyHours: '153.8',
        employerBurden: 'excluded',
        payComponents: ['정액', '초과', '특별급여'],
      },
    ],
  }
  const bodies: Record<string, unknown>[] = [],
    keys: (string | null)[] = []
  const onFixed = vi.fn(),
    onDenied = vi.fn()
  let stored = false
  const api = new PlatformApiClient({
    getToken: async () => 'demo',
    fetcher: vi.fn(async (_url, init) => {
      if (init?.method !== 'POST')
        return json(
          stored
            ? {
                ...options,
                selection: null,
                fixedModel: {
                  id: '10000000-0000-4000-8000-000000000099',
                  sourceManifestHash: fixedHash,
                },
                reasonCodes: ['MODEL_ALREADY_FIXED'],
              }
            : options,
        )
      bodies.push(JSON.parse(String(init.body)))
      keys.push(new Headers(init.headers).get('Idempotency-Key'))
      const status = failures.shift()
      if (!status) stored = true
      return status
        ? json(
            {
              code:
                status === 409 ? 'STALE_REVISION' : status === 403 ? 'FORBIDDEN' : 'INTERNAL_ERROR',
            },
            status,
          )
        : json(
            {
              id: '10000000-0000-4000-8000-000000000099',
              sourceManifestHash: 'b'.repeat(64),
              evaluationRunId: view.context.evaluationRunId,
            },
            201,
          )
    }),
  })
  render(
    <DecisionWorkspaceLabor
      api={api}
      view={view}
      canEvaluate
      onFixed={onFixed}
      onDenied={onDenied}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: '임금 통계 검토' }))
  await screen.findByLabelText('적용할 임금 통계')
  fireEvent.change(screen.getByLabelText('적용할 임금 통계'), { target: { value: '0' } })
  fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(alternative.name) }))
  fireEvent.change(screen.getByLabelText('통계 적용 이유'), {
    target: { value: '검토 업무의 대표 임금으로 사용합니다.' },
  })
  return { view, selection, onFixed, onDenied, bodies, keys }
}
describe('공개 임금의 명시 선택', () => {
  it('역할 대응을 서버 설정에서 받아 역할별 임금 근거를 숫자 재입력 없이 고정합니다', async () => {
    const f = await setup([], 'b'.repeat(64), true)
    expect(screen.getByText(/역할 대응은 고정 운영 설정/)).toBeTruthy()
    expect(screen.getByLabelText(/reviewer · 검수/)).toBeTruthy()
    expect(screen.getByLabelText(/operator · 수락 후 조정 · 대체 수행 · 운영/)).toBeTruthy()
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '임금 근거 고정' }))
    await vi.waitFor(() => expect(f.onFixed).toHaveBeenCalledOnce())
    expect(f.bodies[0]).toMatchObject({
      rolePhaseBindings: [{ sourcePin: { id: '10000000-0000-4000-8000-000000000093' } }],
      laborSelections: [
        { roleId: 'reviewer', phases: ['review'] },
        { roleId: 'operator', phases: ['accepted_adjustment', 'fallback', 'operations'] },
      ],
    })
    expect(JSON.stringify(f.bodies[0])).not.toContain('monthlyWage')
    expect(JSON.stringify(f.bodies[0])).not.toContain('humanMinutesPerItem')
  })
  it('저장 응답과 다시 읽은 근거가 다르면 완료로 표시하지 않는다', async () => {
    const f = await setup([], 'c'.repeat(64))
    fireEvent.click(screen.getByRole('button', { name: '임금 근거 고정' }))
    await screen.findByRole('alert')
    expect(f.onFixed).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('출처·임금·근로시간·부담금 한계를 표시하고 숫자 입력 없이 선택을 고정한다', async () => {
    const f = await setup()
    expect(screen.getByText(/4,205,000/)).toBeTruthy()
    expect(screen.getByText(/153.8/)).toBeTruthy()
    expect(screen.getByText(/상용근로자와 임시일용근로자의 가중평균/)).toBeTruthy()
    expect(screen.getByRole('link', { name: '고용노동부' })).toHaveAttribute(
      'href',
      'https://www.moel.go.kr/',
    )
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '임금 근거 고정' }))
    await vi.waitFor(() => expect(f.onFixed).toHaveBeenCalledOnce())
    expect(f.bodies[0]).toMatchObject({
      evaluationRunId: f.view.context.evaluationRunId,
      laborSelections: [
        {
          reason: '검토 업무의 대표 임금으로 사용합니다.',
          roleId: '검토 담당',
          timeBasis: 'worked',
        },
      ],
    })
    expect(f.bodies[0]).not.toHaveProperty('monthlyWage')
  })
  it('응답 유실 때 같은 본문과 키로 재전송하며 별도 새 저장을 만들지 않는다', async () => {
    const f = await setup([500])
    fireEvent.click(screen.getByRole('button', { name: '임금 근거 고정' }))
    await screen.findByRole('alert')
    expect(screen.getByLabelText('통계 적용 이유')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '동일 요청 다시 시도' }))
    await vi.waitFor(() => expect(f.onFixed).toHaveBeenCalledOnce())
    expect(f.keys[0]).toBe(f.keys[1])
    expect(f.bodies[0]).toEqual(f.bodies[1])
  })
  it('충돌은 적용 이유를 보존하고 명시 재조회 전 고정을 차단한다', async () => {
    await setup([409])
    fireEvent.click(screen.getByRole('button', { name: '임금 근거 고정' }))
    await screen.findByRole('alert')
    expect(screen.getByLabelText('통계 적용 이유')).toHaveValue(
      '검토 업무의 대표 임금으로 사용합니다.',
    )
    expect(screen.getByRole('button', { name: '임금 근거 고정' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '현재 임금 근거 다시 조회' })).toBeTruthy()
  })
  it('권한 회수 시 출처와 금액 및 입력 초안을 지운다', async () => {
    const f = await setup([403])
    fireEvent.click(screen.getByRole('button', { name: '임금 근거 고정' }))
    await screen.findByRole('alert')
    expect(f.onDenied).toHaveBeenCalledOnce()
    expect(screen.queryByText(/4,205,000/)).toBeNull()
    expect(screen.queryByLabelText('통계 적용 이유')).toBeNull()
  })
})
