import { expect, it, vi } from 'vitest'
import {
  ReadFollowupCsv,
  type FollowupCsvDependencies,
} from '@/application/enterprise/use-cases/read-followup-csv'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const pin = 'a'.repeat(64),
  scope = { organizationId: id(1), dataMode: 'demo' as const }
const input = {
  scope,
  caseId: id(2),
  decisionRecordId: id(3),
  comparisonId: id(4),
  expectedComparisonHash: pin,
}
function fixture() {
  const document = {
    ...scope,
    id: id(4),
    caseId: id(2),
    decisionRecordId: id(3),
    payloadHash: pin,
    syntheticDependency: true,
    result: { cost: { status: 'unknown', reasonCode: 'COST_MISSING' } },
    sourcePins: [],
    samples: [],
  }
  const comparison = vi.fn(async () => ({ document, currentRestrictions: [] as string[] })),
    attributions = vi.fn(async () => ({ items: [] }))
  const tx = { followupComparisons: {}, valueAttributions: {} }
  const hasher = vi.fn(async () => 'b'.repeat(64))
  const deps = {
    comparisons: { readInSnapshot: comparison },
    attributions: { listInSnapshot: attributions },
    unitOfWork: {
      readSnapshot: vi.fn(async (work: (value: typeof tx) => Promise<unknown>) => work(tx)),
    },
    hasher: { sha256Hex: hasher },
    requestNow: () => new Date('2026-10-12T00:00:00Z'),
  } as unknown as FollowupCsvDependencies
  const context = {
    now: new Date('2026-10-11T00:00:00Z'),
    actor: {},
    requestId: 'test',
  } as RequestContext
  return { reader: new ReadFollowupCsv(deps), comparison, attributions, document, hasher, context }
}
it('선택 비교와 고정 귀속만 보고 목적으로 재인가하며 미확인 값과 합성 표시를 보존한다', async () => {
  const f = fixture(),
    file = await f.reader.execute(f.context, input)
  expect(file.content).toContain('COST_MISSING')
  expect(file.content).toContain('"syntheticDependency","true"')
  expect(f.comparison).toHaveBeenCalledTimes(3)
  expect(f.comparison).toHaveBeenCalledWith(expect.anything(), scope, input, {}, 'internal_report')
  expect(f.attributions).toHaveBeenCalledWith(
    expect.anything(),
    scope,
    input,
    {},
    'internal_report',
  )
})
it('다른 선택·해시·현재 원천 보고 권리 회수는 CSV를 반환하지 않는다', async () => {
  const f = fixture()
  await expect(
    f.reader.execute(f.context, { ...input, decisionRecordId: id(8) }),
  ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  await expect(
    f.reader.execute(f.context, { ...input, expectedComparisonHash: 'c'.repeat(64) }),
  ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  f.comparison.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
  await expect(f.reader.execute(f.context, input)).rejects.toMatchObject({
    code: 'EVIDENCE_ACCESS_REVOKED',
  })
})
it('이후 선택이 바뀌어도 보고 권리가 있는 고정 비교를 현재 제한과 함께 보존합니다', async () => {
  const f = fixture()
  f.comparison.mockResolvedValue({
    document: f.document,
    currentRestrictions: ['SELECTION_SUPERSEDED'],
  })
  const file = await f.reader.execute(f.context, input)
  expect(file.content).toContain('SELECTION_SUPERSEDED')
  expect(file.content).toContain('currentRestrictions')
  expect(file.fingerprint).toBe(pin)
  expect(f.document.payloadHash).toBe(pin)
})
it('직렬화 뒤 원천 보고 권리가 회수되면 기존 CSV 바이트를 반환하지 않는다', async () => {
  const f = fixture()
  f.hasher.mockImplementation(async () => {
    f.comparison.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    return 'b'.repeat(64)
  })
  await expect(f.reader.execute(f.context, input)).rejects.toMatchObject({
    code: 'EVIDENCE_ACCESS_REVOKED',
  })
})
