import { expect, it, vi } from 'vitest'
import {
  PreparePublicEconomicSources,
  type PublicEconomicSourcePlan,
} from '@/application/enterprise/use-cases/prepare-public-economic-sources'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { Actor } from '@/domain/platform/access/authorize'
const id = '00000000-0000-4000-8000-000000000001'
const actor: Extract<Actor, { kind: 'user' }> = {
  kind: 'user',
  userId: id,
  verifiedEmail: 'publisher@example.com',
  memberships: [],
  platformRoles: ['price_publisher'],
}
const source = {
  sourceKind: 'public_statistics' as const,
  publisher: '한국은행',
  sourceLocation: 'https://ecos.bok.or.kr/',
  accessMethod: 'documented_api' as const,
  sourceUnit: 'annual_percent',
  sourceSchemaVersion: 'fixed-macro-point/1',
  catalogSourceId: null,
}
const plan: PublicEconomicSourcePlan = {
  revisionId: 'fixed-macro-point-1',
  normalizedHash: 'a'.repeat(64),
  source: {
    sourceId: null,
    expected: { revisionId: null, generation: 0 },
    correction: null,
    fields: source,
  },
  rights: {
    evidenceLocation: 'document:bank-use-policy:1',
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: 'allowed',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    },
    validFrom: null,
    validUntil: null,
    attribution: '출처 명시',
    restrictions: [],
  },
}
function fixture(publisher = '한국은행') {
  const saveRights = vi.fn(),
    saveState = vi.fn(),
    saveSource = vi.fn(),
    audit = vi.fn()
  const tx = {
    evidenceAccess: { requireEvidenceWrite: async () => actor },
    publicEconomicInputs: {
      list: async () => [
        {
          kind: 'macro_series',
          revisions: [{ revisionId: plan.revisionId, normalizedHash: plan.normalizedHash }],
        },
      ],
      listFixedItems: async () => [
        { kind: 'macro_series', revisionId: plan.revisionId, itemId: 'rate' },
      ],
      readFixed: async () => ({ sourceRevisionId: id }),
    },
    evidence: {
      getSourceRevision: async () => ({ ...source, publisher, id }),
      getSourceControl: async () => ({ currentStateRevisionId: id, currentRightsRevisionId: id }),
      getSourceState: async () => ({ state: 'withdrawn' }),
      getRightsRevision: async () => ({ permissions: { read: 'denied', process: 'denied' } }),
      saveRightsRevision: saveRights,
      saveSourceState: saveState,
      saveSourceRevision: saveSource,
    },
    audit: { record: audit },
  } as unknown as ObservationTransactionalPorts
  const service = new PreparePublicEconomicSources({
    plans: [plan],
    evidence: {
      uow: {
        run: async () => {
          throw new Error('부모 transaction만 사용합니다.')
        },
      },
      clock: { now: () => new Date().toISOString() },
      ids: { next: () => id },
      hasher: { sha256Hex: async () => 'a'.repeat(64) },
    },
  })
  return { tx, service, saveRights, saveState, saveSource, audit }
}
it('철회·권리 회수된 기존 고정 source도 정상 최초 등록 명령에서 덮어쓰지 않습니다', async () => {
  const f = fixture()
  expect(
    await f.service.execute(
      { actor, requestId: id, now: new Date() },
      { organizationId: id, dataMode: 'demo' },
      f.tx,
    ),
  ).toEqual({
    sources: [{ revisionId: plan.revisionId, sourceRevisionId: id, created: false }],
    rightsAndStateOverwritten: false,
  })
  for (const write of [f.saveRights, f.saveState, f.saveSource, f.audit])
    expect(write).not.toHaveBeenCalled()
})
it('같은 marker에 다른 출처가 등록됐으면 새 값으로 덮지 않고 거절합니다', async () => {
  const f = fixture('다른 게시자')
  await expect(
    f.service.execute(
      { actor, requestId: id, now: new Date() },
      { organizationId: id, dataMode: 'demo' },
      f.tx,
    ),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  expect(f.saveSource).not.toHaveBeenCalled()
})
