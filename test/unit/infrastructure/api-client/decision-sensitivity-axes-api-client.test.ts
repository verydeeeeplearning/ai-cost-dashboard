import { expect, it, vi } from 'vitest'
import { DecisionAnalysisApiClient } from '@/infrastructure/api-client/decision-analysis-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { uid } from '../../domain/enterprise/decision-fixtures'

it('축 정책 조회와 준비는 고정 평가·모델 해시만 전달하고 범위 수치를 입력받지 않습니다', async () => {
  const api = new PlatformApiClient({ getToken: async () => null }),
    signal = new AbortController().signal
  api.request = vi.fn().mockResolvedValue({})
  const input = {
    organizationId: uid(100),
    dataMode: 'demo' as const,
    caseId: uid(101),
    evaluationRunId: uid(102),
    evaluationFingerprint: 'a'.repeat(64),
  }
  const client = new DecisionAnalysisApiClient(api)
  await client.sensitivityAxes(input, signal)
  expect(vi.mocked(api.request).mock.calls[0]![1]).toEqual({ signal })
  const fixed = { ...input, caseRevisionId: uid(103), modelSourceManifestHash: 'b'.repeat(64) }
  await client.prepareSensitivityAxes(fixed, 'same-key', signal)
  expect(vi.mocked(api.request).mock.calls[1]![1]).toEqual({
    method: 'POST',
    signal,
    idempotencyKey: 'same-key',
    body: {
      dataMode: 'demo',
      evaluationRunId: input.evaluationRunId,
      evaluationFingerprint: input.evaluationFingerprint,
      caseRevisionId: fixed.caseRevisionId,
      modelSourceManifestHash: fixed.modelSourceManifestHash,
    },
  })
  expect(() =>
    client.prepareSensitivityAxes({ ...fixed, dataMode: 'customer' }, 'blocked', signal),
  ).toThrow()
})
