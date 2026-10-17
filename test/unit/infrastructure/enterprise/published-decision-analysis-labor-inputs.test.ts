import { describe, expect, it, vi } from 'vitest'
import { PublishedDecisionAnalysisLaborInputs } from '@/infrastructure/enterprise/published-decision-analysis-labor-inputs'
import {
  MoelPublishedLaborReference,
  MOEL_LABOR_REVISION_ID,
  MOEL_LABOR_ITEM_ID,
  MOEL_LABOR_NORMALIZED_HASH,
  prepareMoelPublishedLaborSource,
} from '@/infrastructure/enterprise/moel-published-labor-reference'
import type { DecisionAnalysisLaborSelection } from '@/domain/enterprise/decision-analysis-labor'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  evidenceRights,
  evidenceSource,
  evidenceId,
  fixedEvidenceRevision,
} from '../../../support/enterprise-evidence'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

const context: RequestContext = {
  actor: { kind: 'user', userId: USER_ID, verifiedEmail: null, memberships: [], platformRoles: [] },
  requestId: 'labor-unit',
  now: new Date('2026-10-11T01:00:00.000Z'),
}
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
async function fixture() {
  const plan = prepareMoelPublishedLaborSource(),
    sourceRevisionId = evidenceId(2102)
  const reader = new MoelPublishedLaborReference({
    bindings: { findSourceRevision: async () => sourceRevisionId },
  })
  const value = (await reader.readInput({
    kind: 'labor_statistics',
    revisionId: MOEL_LABOR_REVISION_ID,
    itemId: MOEL_LABOR_ITEM_ID,
  }))!
  const selection: DecisionAnalysisLaborSelection = {
    alternativeRevisionId: evidenceId(301),
    reference: {
      revisionId: MOEL_LABOR_REVISION_ID,
      itemId: MOEL_LABOR_ITEM_ID,
      normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
    },
    roleId: 'representative-worker',
    population: value.reference.population,
    timeBasis: 'worked',
    reason: '직무별 통계가 없는 대표 모집단의 공개 임금을 참조합니다.',
  }
  let rights = fixedEvidenceRevision({
    ...evidenceRights,
    sourceRevisionId,
    sourceKind: 'public_statistics' as const,
  })
  let state = 'available'
  const tx = {
    publicEconomicInputs: reader,
    currentAccess: { requireReadAccess: vi.fn(async () => context.actor) },
    evidence: {
      getSourceRevision: async () => ({
        ...evidenceSource,
        ...plan.source.fields,
        id: sourceRevisionId,
      }),
      getSourceControl: async () => ({ state, currentRightsRevisionId: rights.id }),
      getRightsRevision: async () => rights,
    },
  } as unknown as EnterpriseReadPorts
  const nested = vi.fn(async () => {
    throw new Error('same transaction 경계를 벗어나면 안 됩니다.')
  })
  const uow = { readSnapshot: nested } as unknown as EnterpriseUnitOfWork
  return {
    adapter: new PublishedDecisionAnalysisLaborInputs(uow),
    reader,
    tx,
    selection,
    nested,
    setRights: (patch: Partial<typeof rights>) => {
      rights = fixedEvidenceRevision({ ...rights, ...patch })
    },
    deny: (permission: 'read' | 'process' | 'internal_report') => {
      rights = fixedEvidenceRevision({
        ...rights,
        permissions: { ...rights.permissions, [permission]: 'denied' },
      })
    },
    setState: (next: string) => {
      state = next
    },
  }
}
describe('고정 모델 공개 임금 입력의 같은 transaction 권리와 pin', () => {
  it('공식 월 값과 실근로시간·부담 미확인을 저장하며 nested snapshot을 만들지 않는다', async () => {
    const f = await fixture(),
      basis = (
        await f.adapter.read(
          context,
          { scope, period, selections: [f.selection], purpose: 'process' },
          f.tx,
        )
      )[0]!
    expect(basis.reference).toMatchObject({
      values: { base: '4205000', low: null, high: null },
      monthlyHours: { value: '153.8' },
      employerBurden: 'excluded',
    })
    expect(basis.source).toMatchObject({
      observedAt: null,
      effectivePeriod: null,
      publisher: '고용노동부',
      sourceRevisionId: evidenceId(2102),
    })
    expect(basis.source.sourceLocation).toContain('newsId=156746270')
    expect(f.nested).not.toHaveBeenCalled()
  })
  it('처리권만 회수하면 고정 읽기는 유지하며 pin이 변하지 않는다', async () => {
    const f = await fixture(),
      input = { scope, period, selections: [f.selection], purpose: 'read' as const }
    const before = await f.adapter.read(context, input, f.tx)
    f.deny('process')
    expect(await f.adapter.read(context, input, f.tx)).toEqual(before)
    expect(await f.adapter.read(context, { ...input, purpose: 'internal_report' }, f.tx)).toEqual(
      before,
    )
    await expect(
      f.adapter.read(context, { ...input, purpose: 'process' }, f.tx),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
  it.each(['read', 'internal_report', 'expiry', 'withdrawn'] as const)(
    '현재 %s 제한은 읽기에도 적용한다',
    async (restriction) => {
      const f = await fixture()
      if (restriction === 'expiry') f.setRights({ validUntil: context.now.toISOString() })
      else if (restriction === 'withdrawn') f.setState('withdrawn')
      else f.deny(restriction)
      await expect(
        f.adapter.read(
          context,
          { scope, period, selections: [f.selection], purpose: 'read' },
          f.tx,
        ),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    },
  )
  it('다른 모집단·해시·중복 대안을 받아 임금 원천을 대체하지 않는다', async () => {
    const f = await fixture(),
      input = { scope, period, selections: [f.selection], purpose: 'process' as const }
    await expect(
      f.adapter.read(
        context,
        {
          ...input,
          selections: [
            { ...f.selection, population: { ...f.selection.population, occupation: '개발자' } },
          ],
        },
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'COMPARISON_SCOPE_MISMATCH' })
    await expect(
      f.adapter.read(
        context,
        {
          ...input,
          selections: [
            {
              ...f.selection,
              reference: { ...f.selection.reference, normalizedHash: 'f'.repeat(64) },
            },
          ],
        },
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      f.adapter.read(context, { ...input, selections: [f.selection, f.selection] }, f.tx),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
  })
  it('미확인 고정 참조와 native 공개 reader 부재를 거부한다', async () => {
    const f = await fixture(),
      input = { scope, period, selections: [f.selection], purpose: 'process' as const }
    await expect(
      f.adapter.read(
        context,
        {
          ...input,
          selections: [
            { ...f.selection, reference: { ...f.selection.reference, itemId: 'unknown-role' } },
          ],
        },
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_UNAVAILABLE' })
    await expect(
      f.adapter.read(context, input, { ...f.tx, publicEconomicInputs: undefined }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_UNAVAILABLE' })
  })
  it('고정 metadata와 다른 원값을 reader가 반환해도 저장 basis를 만들지 않는다', async () => {
    const f = await fixture()
    const original = f.reader.readInput.bind(f.reader)
    const tampered = vi.spyOn(f.reader, 'readInput').mockImplementation(async (request) => {
      const value = await original(request)
      return value
        ? {
            ...value,
            reference: {
              ...value.reference,
              values: { ...value.reference.values, base: '4000000' },
            },
          }
        : null
    })
    await expect(
      f.adapter.read(
        context,
        { scope, period, selections: [f.selection], purpose: 'process' },
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    tampered.mockRestore()
  })
})
