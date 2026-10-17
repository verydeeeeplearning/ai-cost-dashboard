import { expect, it } from 'vitest'
import {
  FixedPublicEcbConnector,
  fixedPublicEcbPayload,
} from '@/infrastructure/ingestion/fx/fixed-public-ecb-connector'
import { normalizeFxRows } from '@/application/platform/catalog/normalize-fx-rows'
import {
  scheduledSource,
  collectProblemOf,
} from '@/application/platform/use-cases/ingestion/ingestion-runs'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'
import {
  FIXED_PUBLIC_ECB_CONNECTOR,
  FIXED_PUBLIC_ECB_PARSER,
} from '@/application/platform/fixed-public-fx-policy'

it('고정 ECB 교차 환율은 원래 두 인용·기준일·반올림 정책을 보존해 기존 정상 정규화로 전달합니다', async () => {
  const page = await new FixedPublicEcbConnector().fetchPage(null)
  const body = JSON.parse(new TextDecoder().decode(page.evidence.bytes))
  expect(body.originalReference.quotesAgainstEUR).toEqual({ USD: '1.1206', KRW: '1503.27' })
  expect(body.rounding).toBe('decimal-12-half-even')
  expect(body.actualTransactionRateConfirmed).toBe(false)
  expect(page.evidence.observedAt.toISOString()).toBe('2026-10-10T19:32:48.000Z')
  const normal = normalizeFxRows(page.fxRows!, { today: '2026-10-11' })
  expect(normal).toHaveLength(1)
  expect(normal[0]?.issues).toEqual([])
  expect(normal[0]?.payload).toEqual({ ...fixedPublicEcbPayload(), rate: '1341.486703551669' })
})
it('고정 한 페이지는 임의 커서로 새 환율을 만들지 않습니다', async () => {
  await expect(new FixedPublicEcbConnector().fetchPage('next')).rejects.toMatchObject({
    code: 'SOURCE_CURSOR_INVALID',
  })
})
it('고정 공개 환율은 공통 수동 수집이 가능하고 예약 수집에서 제외합니다', () => {
  const source = {
    id: '00000000-0000-4000-8000-000000000001',
    kind: 'fx' as const,
    scope: { kind: 'public' as const },
    connectorType: FIXED_PUBLIC_ECB_CONNECTOR,
    parserVersion: FIXED_PUBLIC_ECB_PARSER,
    enabled: true,
    autoPublish: false,
  }
  expect(collectProblemOf(source, new RegisteredSourceConnectors())).toBeNull()
  expect(scheduledSource(source)).toBe(false)
  expect(
    new RegisteredSourceConnectors().connectorFor({
      ...source,
      scope: { kind: 'organization', organizationId: source.id },
    }),
  ).toBeNull()
})
