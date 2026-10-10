import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DecisionWorkspaceModelCosts } from '@/app/enterprise/decision-workspace-model-costs'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
describe('모델 대안 비용의 검토·저장 화면', () => {
  it('이미 저장한 평가에서도 새로 고정한 모델을 검토하고 후속 평가로 이동합니다', async () => {
    const original = await decisionWorkspaceScreenFixture()
    const alternativeRevisionId = original.table[1]!.alternativeRevisionId
    const view = {
      ...original,
      modelCostOrigins: [
        {
          alternativeRevisionId,
          sourceEvaluationRunId: original.context.evaluationRunId,
          modelSourceManifestHash: 'a'.repeat(64),
          unclassifiedFixedCost: null,
          missingFields: [],
          purpose: 'conditional_operating_estimate' as const,
        },
      ],
    }
    const onEvaluation = vi.fn()
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic',
      fetcher: vi.fn(async (_url, init) => {
        if (init?.method === 'POST') {
          expect(JSON.parse(String(init.body)).evaluationRunId).toBe(view.context.evaluationRunId)
          return json({ id: '00000000-0000-4000-8000-000000087654' }, 201)
        }
        return json({
          format: 'ai-cost-dashboard/decision-model-cost-preview',
          context: view.context,
          startAvailable: true,
          reasonCodes: [],
          applied: view.modelCostOrigins,
          model: {
            caseRevisionId: view.context.caseRevisionId,
            sourceManifestHash: 'b'.repeat(64),
            projectionHash: 'c'.repeat(64),
            alternatives: [
              {
                alternativeRevisionId,
                isBaseline: false,
                cost: {
                  status: 'unknown',
                  reasonCode: 'EMPLOYER_BURDEN_UNCONFIRMED',
                  missingFields: ['employerBurden'],
                  knownPartial: { amount: '4205000', currency: 'KRW' },
                },
                unclassifiedFixedCost: null,
                missingFields: ['employerBurden'],
                eligible: true,
              },
            ],
          },
        })
      }),
    })
    render(
      <DecisionWorkspaceModelCosts
        api={api}
        view={view}
        canEvaluate
        onEvaluation={onEvaluation}
        onDenied={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '다시 비용 검토' }))
    fireEvent.click(await screen.findByRole('button', { name: '이 조건으로 비교 저장' }))
    await waitFor(() =>
      expect(onEvaluation).toHaveBeenCalledWith('00000000-0000-4000-8000-000000087654'),
    )
  })
  it('금액 입력 없이 검토하고 실패 후 같은 멱등 키로 저장을 재시도합니다', async () => {
    const view = await decisionWorkspaceScreenFixture(),
      keys: (string | null)[] = [],
      onEvaluation = vi.fn()
    const preview = {
      format: 'ai-cost-dashboard/decision-model-cost-preview',
      context: view.context,
      startAvailable: true,
      reasonCodes: [],
      applied: [],
      model: {
        caseRevisionId: view.context.caseRevisionId,
        sourceManifestHash: 'a'.repeat(64),
        projectionHash: 'b'.repeat(64),
        alternatives: [
          {
            alternativeRevisionId: view.table[1]!.alternativeRevisionId,
            isBaseline: false,
            cost: {
              status: 'unknown',
              reasonCode: 'FIXED_COST_CLASSIFICATION_UNCONFIRMED',
              missingFields: ['fixedCostClassification'],
              knownPartial: { amount: '1234', currency: 'KRW' },
            },
            unclassifiedFixedCost: { amount: '1400000', currency: 'KRW' },
            missingFields: ['fixedCostClassification'],
            eligible: true,
          },
        ],
      },
    }
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic',
      fetcher: vi.fn(async (_url, init) => {
        if (init?.method !== 'POST') return json(preview)
        keys.push(new Headers(init.headers).get('Idempotency-Key'))
        expect(JSON.parse(String(init.body))).not.toHaveProperty('amount')
        return keys.length === 1
          ? json({ code: 'INTERNAL_ERROR', message: '저장 실패' }, 500)
          : json({ id: view.context.evaluationRunId }, 201)
      }),
    })
    render(
      <DecisionWorkspaceModelCosts
        api={api}
        view={view}
        canEvaluate
        onDenied={vi.fn()}
        onEvaluation={onEvaluation}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '대안 비용 검토' }))
    const save = await screen.findByRole('button', { name: '이 조건으로 비교 저장' })
    expect(screen.getByText('1,400,000 KRW · 분류 미확인')).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(save)
    await screen.findByRole('alert')
    fireEvent.click(save)
    await waitFor(() => expect(onEvaluation).toHaveBeenCalledWith(view.context.evaluationRunId))
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
  })
  it('저장한 대안은 조건부 비용과 미분류 금액·원래 기준 평가를 표시합니다', async () => {
    const view = await decisionWorkspaceScreenFixture(),
      source = view.context.evaluationRunId
    const fetcher = vi.fn()
    render(
      <DecisionWorkspaceModelCosts
        api={new PlatformApiClient({ getToken: async () => '', fetcher })}
        view={{
          ...view,
          modelCostOrigins: [
            {
              alternativeRevisionId: view.table[1]!.alternativeRevisionId,
              sourceEvaluationRunId: source,
              modelSourceManifestHash: 'a'.repeat(64),
              unclassifiedFixedCost: { amount: '1400000', currency: 'KRW' },
              missingFields: ['fixedCostClassification'],
              purpose: 'conditional_operating_estimate',
              laborReference: {
                publisher: '고용노동부',
                sourceLocation:
                  'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156746270',
                periodLabel: '2025년',
                roleId: 'support-agent',
                reason: '전체 직무 대표 역할에 적용한 가정입니다.',
                employerBurden: 'unknown',
              },
            },
          ],
        }}
        canEvaluate
        onEvaluation={vi.fn()}
        onDenied={vi.fn()}
      />,
    )
    expect(
      screen.getByRole('link', { name: '원래 기준 평가·수요 분석' }).getAttribute('href'),
    ).toContain(source)
    expect(screen.getByText(/실현 절감을 확정하지 않습니다/)).toBeTruthy()
    expect(screen.getByRole('link', { name: '고용노동부 통계' })).toBeTruthy()
    expect(screen.getByText(/공개 임금 부분만 반영 · 사용자 부담금 미확인/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '이 조건으로 비교 저장' })).toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
  })
})
