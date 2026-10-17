import { expect, it, vi } from 'vitest'
import { DecisionFollowupViewApiClient } from '@/infrastructure/api-client/decision-followup-view-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { supplyChainFollowupFixture } from '../../../support/supply-chain-followup-fixture'
import { uid } from '../../domain/enterprise/decision-fixtures'

it('명시 고정 공급망 pin·등록 관측 selector·취소 signal을 기존 GET으로 전달합니다', async () => {
  const f = await supplyChainFollowupFixture(),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue(f.legacyView)
  const controller = new AbortController()
  await new DecisionFollowupViewApiClient(api).read(
    { ...f.request, observationEvidenceRevisionId: uid(920) },
    controller.signal,
  )
  const [url, options] = vi.mocked(api.request).mock.lastCall!
  expect(String(url)).toContain('contractVersion=token-supply-chain%2F1')
  expect(String(url)).toContain(`supplyChainEvaluationId=${f.stored.id}`)
  expect(String(url)).toContain(`supplyChainFingerprint=${f.stored.document.fingerprint}`)
  expect(String(url)).toContain(`alternativeRevisionId=${f.request.alternativeRevisionId}`)
  expect(String(url)).toContain(`observationEvidenceRevisionId=${uid(920)}`)
  expect(options).toMatchObject({ signal: controller.signal })
})
it('구형 조회에는 공급망 default 형식을 주입하지 않습니다', async () => {
  const f = await supplyChainFollowupFixture(),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue(f.legacyView)
  await new DecisionFollowupViewApiClient(api).read({
    scope: f.request.scope,
    caseId: f.request.caseId,
    decisionRecordId: f.request.decisionRecordId,
  })
  expect(String(vi.mocked(api.request).mock.lastCall![0])).not.toContain('contractVersion')
})
