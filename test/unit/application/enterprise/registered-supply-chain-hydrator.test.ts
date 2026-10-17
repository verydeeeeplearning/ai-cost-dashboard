import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { RegisteredSupplyChainComparisonHydrator } from '@/application/enterprise/registered-supply-chain-hydrator'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { SupplyChainComparisonInput } from '@/application/enterprise/supply-chain-comparison'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
const selection = {
  kind: 'gpu_recipe' as const,
  benchmark: {
    snapshotId: 'snapshot/1',
    contentHash: 'a'.repeat(64),
    modelKey: 'model-1',
    scenarioId: 'workload-1',
    precision: 'bf16',
    hardwareId: 'h100',
    curveId: 'curve-1',
  },
  price: null,
}
const input = async (): Promise<SupplyChainComparisonInput> => ({
  contractVersion: 'token-supply-chain/1',
  caseRevision,
  alternatives: [
    makeAlternative(6),
    {
      ...makeAlternative(8),
      publicEvidenceTransfer: {
        format: 'token-supply-chain-evidence-transfer',
        version: 1,
        selection,
        selectionHash: await hasher.sha256Hex(canonicalJson(selection)),
        previewHash: 'b'.repeat(64),
        referenceManifestHash: 'c'.repeat(64),
      },
    },
  ],
  evidence: [],
  registeredResults: [],
  publicEvidence: [],
  observationCosts: [],
  capacity: null,
  contractCash: null,
})
const value = {
  id: 'snapshot/1/curve-1/p99',
  sourceKey: 'inferencex',
  snapshotId: 'snapshot/1',
  snapshotHash: 'a'.repeat(64),
  sourceRecordKey: 'curve-1',
  metric: 'p99',
  value: null,
  low: null,
  high: null,
  unit: 'milliseconds',
  conditions: { availability: 'source_row_unavailable' },
  attribution: 'InferenceX',
  permittedUses: ['reference'],
}
const fixture = () => {
  const read = vi.fn(async () => ({
    selection,
    referenceManifestHash: 'c'.repeat(64),
    publicEvidence: [value],
  }))
  const tx = {
    registeredPublicSelections: { read },
    currentAccess: { requireReadAccess: vi.fn() },
  } as unknown as EnterpriseReadPorts
  return {
    read,
    tx,
    service: new RegisteredSupplyChainComparisonHydrator({ hasher }),
    context: {} as RequestContext,
  }
}

describe('같은 snapshot의 등록 공개 값 hydrate', () => {
  it('원값 null과 source hash를 전달하고 공개 p99를 새로 만들지 않습니다', async () => {
    const f = fixture(),
      base = await input()
    const result = await f.service.prepare(f.context, base, f.tx, { scenarioIds: [] })
    expect(result.publicEvidence).toEqual([value])
    expect(result.alternatives).toEqual(base.alternatives)
    expect(result.registeredResults).toEqual(base.registeredResults)
    expect(result.capacity).toBeNull()
    expect(f.read).toHaveBeenCalledWith(selection, 'process')
  })
  it('같은 원천 값은 한번만 읽고 다른 hash의 행은 합치지 않습니다', async () => {
    const f = fixture(),
      base = await input()
    const shared = {
      ...base,
      alternatives: base.alternatives.map((row) => ({
        ...row,
        publicEvidenceTransfer: base.alternatives[1]!.publicEvidenceTransfer,
      })),
    }
    expect(
      (await f.service.prepare(f.context, shared, f.tx, { scenarioIds: [] })).publicEvidence,
    ).toEqual([value])
    expect(f.read).toHaveBeenCalledTimes(1)
    f.read.mockResolvedValue({
      selection,
      referenceManifestHash: 'd'.repeat(64),
      publicEvidence: [value],
    })
    await expect(
      f.service.prepare(f.context, base, f.tx, { scenarioIds: [] }),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  })
  it('등록되지 않은 선언 공급안과 공개 reader 부재는 정상 계산으로 위장하지 않습니다', async () => {
    const f = fixture()
    await expect(
      f.service.prepare(f.context, await input(), f.tx, { scenarioIds: ['free-form-new-plan'] }),
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
    await expect(
      f.service.prepare(
        f.context,
        await input(),
        { ...f.tx, registeredPublicSelections: undefined },
        { scenarioIds: [] },
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
})
