import { expect, it, vi } from 'vitest'
import { PublicGpuApiClient } from '@/infrastructure/api-client/public-gpu-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { uid } from '../../domain/enterprise/decision-fixtures'

it('공개 GPU 단가·수량 대신 서버 후보와 고정 평가만 전송하며 취소 신호를 전달합니다', async () => {
  const platform = new PlatformApiClient({ getToken: async () => null })
  platform.request = vi.fn().mockResolvedValue({})
  const client = new PublicGpuApiClient(platform),
    abort = new AbortController()
  const input = {
    organizationId: uid(100),
    dataMode: 'demo' as const,
    caseId: uid(101),
    evaluationRunId: uid(102),
    evaluationFingerprint: 'a'.repeat(64),
    alternativeRevisionId: uid(103),
  }
  await client.preview(input, abort.signal)
  expect(platform.request).toHaveBeenLastCalledWith(
    expect.stringContaining('/public-gpu?dataMode=demo&'),
    { signal: abort.signal },
  )
  await client.fromProfile(
    { ...input, profileCandidateId: 'company-aws-p5-1' },
    'stable-key',
    abort.signal,
  )
  expect(platform.request).toHaveBeenLastCalledWith(
    expect.stringContaining('/public-gpu/from-profile'),
    {
      method: 'POST',
      idempotencyKey: 'stable-key',
      signal: abort.signal,
      body: {
        dataMode: 'demo',
        evaluationFingerprint: input.evaluationFingerprint,
        alternativeRevisionId: input.alternativeRevisionId,
        profileCandidateId: 'company-aws-p5-1',
      },
    },
  )
  expect(() =>
    client.fromProfile(
      { ...input, dataMode: 'customer', profileCandidateId: 'company-aws-p5-1' },
      'not-sent',
      abort.signal,
    ),
  ).toThrow()
  expect(platform.request).toHaveBeenCalledTimes(2)
})
