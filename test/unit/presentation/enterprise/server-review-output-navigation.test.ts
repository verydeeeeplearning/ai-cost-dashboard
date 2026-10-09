import { describe, expect, it } from 'vitest'
import {
  serverReviewOutputHref,
  serverReviewOutputTarget,
  serverReviewReturnHref,
  serverReviewReceiptId,
  serverReviewServerReturnPath,
} from '@/app/enterprise/server/server-review-output-navigation'
const org = '00000000-0000-4000-8000-000000000201',
  run = '00000000-0000-4000-8000-000000000601',
  fingerprint = 'a'.repeat(64)
describe('고정 보고 주소의 자료 모드', () => {
  it('customer Economic 고정 대상과 저장 당시 복귀 위치를 왕복 보존한다', () => {
    const target = {
      scope: { organizationId: org, dataMode: 'customer' as const },
      kind: 'economic' as const,
      runId: run,
      expectedFingerprint: fingerprint,
      returnPath: '/enterprise/synthetic-server/prepare-customer-review',
      returnPeriod: { start: '2026-10-01T00:00:00Z', end: '2026-10-08T00:00:00Z', timeZone: 'UTC' },
    }
    const href = serverReviewOutputHref(target),
      q = new URL(href, 'http://localhost:3192').searchParams
    expect(q.get('dataMode')).toBe('customer')
    expect(serverReviewOutputTarget(q)).toEqual(target)
    const fixed = {
      kind: 'economic' as const,
      runId: run,
      revisionId: run,
      format: 'ai-cost-dashboard/economic-evaluation',
      version: 1,
      engineVersion: 'enterprise-economic-1.0.0',
      inputHash: fingerprint,
      resultHash: fingerprint,
      fingerprint,
      fingerprintBasis: 'revision_payload_hash' as const,
    }
    const receipt = {
      id: run,
      fixed,
      returnPosition: {
        path: target.returnPath,
        scope: target.scope,
        selection: { kind: target.kind, runId: run },
        period: target.returnPeriod,
        filter: {
          period: null,
          targetKind: null,
          status: null,
          search: '',
          limit: 20,
          sort: 'created_desc_id_asc' as const,
        },
      },
    }
    const back = new URL(serverReviewReturnHref(receipt), 'http://localhost:3192')
    expect(back.pathname).toBe(target.returnPath)
    expect(back.searchParams.get('dataMode')).toBe('customer')
    expect(back.searchParams.get('exportId')).toBe(run)
  })
  it('기존 mode 없는 demo 주소는 유지하며 불완전·중복·잘못된 mode/hash는 fixture fallback으로 숨기지 않는다', () => {
    expect(serverReviewOutputTarget(new URLSearchParams())).toBeNull()
    const q = new URLSearchParams({ organizationId: org, kind: 'tca', runId: run, fingerprint })
    expect(serverReviewOutputTarget(q)?.scope.dataMode).toBe('demo')
    for (const extra of ['dataMode=other', 'kind=unknown', 'fingerprint=bad', 'runId=not-uuid']) {
      const bad = new URLSearchParams(q)
      const [key, value] = extra.split('=')
      bad.set(key!, value!)
      expect(() => serverReviewOutputTarget(bad)).toThrow()
    }
    const duplicate = new URLSearchParams(q)
    duplicate.append('dataMode', 'demo')
    duplicate.append('dataMode', 'customer')
    expect(() => serverReviewOutputTarget(duplicate)).toThrow()
    expect(() => serverReviewOutputTarget(new URLSearchParams({ runId: run }))).toThrow()
    expect(() => serverReviewOutputTarget(new URLSearchParams({ dataMode: 'customer' }))).toThrow()
  })
})

it('같은 페이지의 새 run·다른 모드·지문은 옛 URL receipt를 상속하지 않고 자기 scope/run의 저장 참조만 사용한다', () => {
  const target = {
      scope: { organizationId: org, dataMode: 'customer' as const },
      kind: 'economic' as const,
      runId: run,
      expectedFingerprint: fingerprint,
    },
    oldReceipt = '00000000-0000-4000-8000-000000000701',
    ownReceipt = '00000000-0000-4000-8000-000000000702',
    q = new URL(serverReviewOutputHref(target, oldReceipt), 'http://localhost:3192').searchParams
  expect(serverReviewReceiptId(q, target, null)).toBe(oldReceipt)
  expect(serverReviewReceiptId(q, { ...target, runId: ownReceipt }, null)).toBeNull()
  expect(serverReviewReceiptId(q, { ...target, runId: ownReceipt }, ownReceipt)).toBe(ownReceipt)
  expect(
    serverReviewReceiptId(q, { ...target, scope: { ...target.scope, dataMode: 'demo' } }, null),
  ).toBeNull()
  expect(
    serverReviewReceiptId(q, { ...target, expectedFingerprint: 'b'.repeat(64) }, null),
  ).toBeNull()
  expect(
    serverReviewReceiptId(new URLSearchParams({ exportId: oldReceipt }), target, ownReceipt),
  ).toBe(ownReceipt)
})

it('합성 화면 복귀는 서버 조직 검토 경로와 구분하며 저장 receipt의 정식 경로는 보존한다', () => {
  const target = {
    scope: { organizationId: org, dataMode: 'customer' as const },
    kind: 'economic' as const,
    runId: run,
    expectedFingerprint: fingerprint,
    returnPath: '/enterprise/synthetic-server/prepare-customer-review',
  }
  expect(serverReviewServerReturnPath(target)).toBe(`/enterprise/${org}/reviews`)
  expect(
    serverReviewServerReturnPath({ ...target, returnPath: `/enterprise/${org}/services/${run}` }),
  ).toBe(`/enterprise/${org}/services/${run}`)
  const receipt = {
    id: run,
    fixed: { kind: target.kind, runId: run, fingerprint },
    returnPosition: {
      scope: target.scope,
      path: `/enterprise/${org}/reviews`,
      selection: { kind: target.kind, runId: run },
      filter: {},
      period: {},
    },
  } as unknown as Parameters<typeof serverReviewReturnHref>[0]
  expect(new URL(serverReviewReturnHref(receipt, target), 'http://localhost:3192').pathname).toBe(
    target.returnPath,
  )
  expect(receipt.returnPosition.path).toBe(`/enterprise/${org}/reviews`)
  expect(
    new URL(serverReviewReturnHref(receipt, { ...target, runId: org }), 'http://localhost:3192')
      .pathname,
  ).toBe(receipt.returnPosition.path)
})
