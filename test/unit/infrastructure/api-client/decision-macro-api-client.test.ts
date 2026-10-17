import { expect, it, vi } from 'vitest'
import { DecisionMacroApiClient } from '@/infrastructure/api-client/decision-macro-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { uid } from '../../domain/enterprise/decision-fixtures'

it('고정 평가·대안·명시 정책만 조회하고 숫자나 쓰기 요청은 전송하지 않습니다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue({})
  const controller = new AbortController()
  await new DecisionMacroApiClient(api).preview(
    {
      organizationId: uid(100),
      dataMode: 'demo',
      caseId: uid(101),
      evaluationRunId: uid(102),
      evaluationFingerprint: 'a'.repeat(64),
      alternativeRevisionId: uid(103),
    },
    controller.signal,
    uid(104),
  )
  const [path, options] = vi.mocked(api.request).mock.calls[0]!
  const url = new URL(path, 'https://dashboard.example')
  expect(url.pathname).toContain('/macro-investment')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    dataMode: 'demo',
    evaluationRunId: uid(102),
    fingerprint: 'a'.repeat(64),
    alternativeRevisionId: uid(103),
    policyId: uid(104),
  })
  expect(options).toEqual({ signal: controller.signal })
})

it('회사 정책 준비는 금리나 현금 금액을 받지 않고 같은 고정 대상과 멱등 키만 전달합니다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null }),
    controller = new AbortController()
  api.request = vi.fn().mockResolvedValue({})
  const input = {
    organizationId: uid(100),
    dataMode: 'demo' as const,
    caseId: uid(101),
    evaluationRunId: uid(102),
    evaluationFingerprint: 'a'.repeat(64),
    alternativeRevisionId: uid(103),
  }
  await new DecisionMacroApiClient(api).prepareCompany(input, 'stable-key', controller.signal)
  expect(api.request).toHaveBeenCalledWith(
    expect.stringContaining('/macro-investment/from-company-profile'),
    {
      method: 'POST',
      signal: controller.signal,
      idempotencyKey: 'stable-key',
      body: {
        dataMode: 'demo',
        evaluationFingerprint: input.evaluationFingerprint,
        alternativeRevisionId: input.alternativeRevisionId,
      },
    },
  )
  expect(() =>
    new DecisionMacroApiClient(api).prepareCompany(
      { ...input, dataMode: 'customer' },
      'not-sent',
      controller.signal,
    ),
  ).toThrow()
})
