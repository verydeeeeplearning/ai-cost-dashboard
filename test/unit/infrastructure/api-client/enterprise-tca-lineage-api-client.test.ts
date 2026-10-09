import { describe, expect, it, vi } from 'vitest'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseTcaLineageApiClient } from '@/infrastructure/api-client/enterprise-tca-lineage-api-client'
import {
  lineageView,
  lineageLedger,
  lineageEvidence,
  lineageBinding,
  lineageRestricted,
} from '../../../support/enterprise-ui-lineage'
const scope = { organizationId: lineageView.organizationId, dataMode: lineageView.dataMode }
function setup(values: readonly unknown[]) {
  const api = new PlatformApiClient({ getToken: async () => 'synthetic' })
  const request = vi.spyOn(api, 'request')
  for (const v of values)
    v instanceof Error ? request.mockRejectedValueOnce(v) : request.mockResolvedValueOnce(v)
  return { client: new EnterpriseTcaLineageApiClient(api), request }
}
describe('고정 TC 근거 현재 읽기 adapter', () => {
  it('entity head 없이 fixed revision/hash를 조회하고 현재 head generation 증가를 허용한다', async () => {
    const { client, request } = setup([lineageView, lineageLedger, lineageView])
    const s = await client.read(scope, lineageView.runId)
    expect(s.ledger?.generation).toBe(7)
    expect(request.mock.calls[1]?.[0]).toContain(
      `/tca-ledger-revisions/${lineageLedger.revision.id}?dataMode=demo&expectedLedgerHash=${lineageLedger.revision.payloadHash}`,
    )
    expect(request.mock.calls.every((c) => !c[1]?.method)).toBe(true)
  })
  it('restricted이면 ledger/source GET과 금액 projection을 만들지 않는다', async () => {
    const { client, request } = setup([lineageRestricted])
    const s = await client.read(scope, lineageView.runId)
    expect(s.ledger).toBeNull()
    expect(s.view.document).toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('line hash/manifest가 다르면 현재 편집값으로 대체하지 않는다', async () => {
    const { client } = setup([
      lineageView,
      {
        ...lineageLedger,
        revision: {
          ...lineageLedger.revision,
          lines: lineageLedger.revision.lines.map((l) => ({ ...l, payloadHash: '0'.repeat(64) })),
        },
      },
    ])
    await expect(client.read(scope, lineageView.runId)).rejects.toThrow(/고정/)
  })
  it('ledger 조회 사이 read 회수는 최종 TC 재확인으로 마스킹한다', async () => {
    const { client } = setup([lineageView, lineageLedger, lineageRestricted])
    expect((await client.read(scope, lineageView.runId)).ledger).toBeNull()
  })
  it('E02는 고정 업무 대상·적용범위와 binding hash를 확인하고 TC를 다시 읽는다', async () => {
    const { client, request } = setup([
      lineageView,
      lineageLedger,
      lineageView,
      lineageEvidence,
      lineageView,
    ])
    const s = { view: lineageView, ledger: lineageLedger, allocation: null }
    const v = await client.readEvidence(scope, s, lineageBinding)
    expect(v.evidence?.fixed.evidence.id).toBe(lineageBinding.evidence.id)
    const url = new URL(String(request.mock.calls[3]?.[0]), 'https://local.invalid')
    expect(url.searchParams.get('targetRevisionId')).toBe(
      lineageLedger.boundary.target.type === 'service'
        ? lineageLedger.boundary.target.serviceRevisionId
        : '',
    )
    expect(url.searchParams.get('applicabilityScope')).toBe('organization')
  })
  it('public applicability 404만 org 범위로 재조회하며 다른 오류는 확장하지 않는다', async () => {
    const b = {
      ...lineageBinding,
      ref: {
        scope: 'public' as const,
        dataType: 'telemetry' as const,
        revisionId: lineageBinding.ref.revisionId,
        applicabilityRevisionId: lineageBinding.ref.applicabilityRevisionId,
      },
    }
    const v = {
      ...lineageView,
      document: {
        ...lineageView.document,
        inputManifest: { ...lineageView.document.inputManifest, evidenceBindings: [b] },
      },
    }
    const l = {
      ...lineageLedger,
      revision: {
        ...lineageLedger.revision,
        lines: lineageLedger.revision.lines.map((x) => ({ ...x, evidence: [b.ref] })),
      },
    }
    const { client, request } = setup([v, l, v, new PlatformApiError(403, { code: 'FORBIDDEN' })])
    await expect(
      client.readEvidence(scope, { view: v, ledger: l, allocation: null }, b),
    ).rejects.toMatchObject({ status: 403 })
    expect(request).toHaveBeenCalledTimes(4)
  })
  it('고정 source hash 불일치와 E02 current read 거부는 본문 채택을 차단한다', async () => {
    for (const e of [
      {
        ...lineageEvidence,
        fixed: {
          ...lineageEvidence.fixed,
          source: { ...lineageEvidence.fixed.source, payloadHash: '0'.repeat(64) },
        },
      },
      {
        ...lineageEvidence,
        current: {
          ...lineageEvidence.current,
          uses: {
            ...lineageEvidence.current.uses,
            read: { allowed: false, reason: 'denied' as const },
          },
        },
      },
    ]) {
      const { client } = setup([lineageView, lineageLedger, lineageView, e])
      await expect(
        client.readEvidence(
          scope,
          { view: lineageView, ledger: lineageLedger, allocation: null },
          lineageBinding,
        ),
      ).rejects.toThrow()
    }
  })
  it('withdrawn의 read 허용은 과거 고정 bytes와 현재 경고를 함께 보존한다', async () => {
    const e = {
      ...lineageEvidence,
      current: {
        ...lineageEvidence.current,
        state: 'withdrawn' as const,
        newAdoptionAllowed: false,
      },
    }
    const { client } = setup([lineageView, lineageLedger, lineageView, e, lineageView])
    const v = await client.readEvidence(
      scope,
      { view: lineageView, ledger: lineageLedger, allocation: null },
      lineageBinding,
    )
    expect(v.evidence?.current.state).toBe('withdrawn')
    expect(v.snapshot.view.document?.fingerprint).toBe(lineageView.fingerprint)
  })
})
