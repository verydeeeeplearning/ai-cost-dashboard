import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { gpuPriceCatalogSchema } from '@/infrastructure/reference-data/gpu-price-catalog-schema'
import {
  createD4ProviderPublicFixture,
  D4_PUBLIC_CATALOG_PATH,
  D4_PUBLIC_RIGHTS_FIXTURE_LOCATION,
} from '../../../support/evidence-d4-provider-public'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'

const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const findings: Record<string, unknown>[] = []

afterAll(async () => {
  const directory = resolve('.data/evidence-d4-reverify/provider-canonical-rerun')
  await mkdir(directory, { recursive: true })
  await writeFile(
    resolve(directory, 'canonical-findings.json'),
    JSON.stringify(
      {
        baseline: 'd4b44b63c33f37fb3ab61cac283b50d81ad7423a',
        adapter: 'actual migrated PGlite, production Enterprise UoW/repositories/use cases',
        originalProviderOracle: 'unchanged; separate compatibility 22P02 failures remain',
        publicData: D4_PUBLIC_CATALOG_PATH,
        synthetic: ['actor', 'organization', 'service', '46720 GPU-hours', 'rights permissions'],
        originalPublicRights: 'unconfirmed',
        findings,
      },
      null,
      2,
    ) + '\n',
  )
})

describe('d4 고정 공개 provider 근거의 별도 canonical 대조', () => {
  let f: Awaited<ReturnType<typeof createD4ProviderPublicFixture>>
  beforeEach(async () => {
    f = await createD4ProviderPublicFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })

  it('P01 partial 고정 공개 원문·가격·catalogId와 org 업무의 UUID 사슬을 보존한다', async () => {
    const proof = f.publicProof
    const catalog = gpuPriceCatalogSchema.parse(
      JSON.parse(new TextDecoder().decode(proof.rawBytes)),
    )
    expect(proof.catalogId).toBe('gpu-prices-2026-10')
    expect(hash(proof.rawBytes)).toBe(proof.rawBytesHash)
    expect(
      f.originalFields.candidates.every(
        (candidate) => candidate.evidence[0]!.revisionId === proof.catalogId,
      ),
    ).toBe(true)
    const saved = await f.create()
    expect(saved.alternatives).toHaveLength(3)
    expect(new Set(saved.alternatives.map((alternative) => alternative.id)).size).toBe(3)
    const amounts = saved.alternatives.map(
      (alternative) => alternative.components[0]!.costLines[0]!.cost,
    )
    expect(amounts).toEqual([
      { status: 'calculated', value: { amount: '321433.6', currency: 'USD' } },
      { status: 'calculated', value: { amount: '401792', currency: 'USD' } },
      { status: 'calculated', value: { amount: '775154.88', currency: 'USD' } },
    ])
    const rows = await f.dependencies.unitOfWork.readSnapshot(async (tx) => {
      const restored = []
      for (const binding of proof.bindings) {
        const fixed = await tx.evidence.readFixedEvidenceBinding(
          { scope: 'organization', ...f.scope },
          binding.ref.revisionId,
          binding.ref.applicabilityRevisionId,
          f.service.revision.id,
        )
        expect(fixed).not.toBeNull()
        expect(fixed).toEqual({
          source: binding.source,
          evidence: binding.evidence,
          capture: binding.capture,
          rights: binding.rights,
          applicability: binding.applicability,
        })
        expect(fixed!.source.context).toEqual({ scope: 'public' })
        expect(fixed!.source.sourceKind).toBe('official_price')
        expect(fixed!.evidence.provenance).toEqual({
          sourceKind: 'official_price',
          syntheticDependency: false,
        })
        expect(fixed!.applicability.context).toEqual({ scope: 'organization', ...f.scope })
        expect(fixed!.applicability.evidenceContext).toEqual({ scope: 'public' })
        expect(fixed!.applicability.target).toEqual({
          type: 'business_service',
          entityId: f.service.service.id,
          revisionId: f.service.revision.id,
        })
        const bytes = await tx.evidence.readCaptureBytes(
          { scope: 'public' },
          binding.capture.id,
          f.context.now.toISOString(),
        )
        expect(bytes).not.toBeNull()
        expect(Buffer.compare(Buffer.from(bytes!), Buffer.from(proof.rawBytes))).toBe(0)
        expect(hash(bytes!)).toBe(proof.rawBytesHash)
        expect(fixed!.capture.capture).toMatchObject({
          mode: 'stored',
          rawBytesHash: proof.rawBytesHash,
          byteLength: proof.rawBytes.byteLength,
        })
        expect(fixed!.rights.evidenceLocation).toBe(D4_PUBLIC_RIGHTS_FIXTURE_LOCATION)
        expect(binding.originalRights).toBe('unconfirmed')
        expect(binding.rightsSetting).toBe('synthetic_test_only')
        expect(fixed!.evidence.method).toContain('catalogId=' + proof.catalogId)
        expect(fixed!.evidence.method).toContain('entryId=' + binding.entryId)
        expect(fixed!.evidence.method).toContain(binding.originalPublicSourceLocation)
        restored.push(binding)
      }
      return restored
    })
    const view = await f.decisions.read(f.context, {
      scope: f.scope,
      caseId: saved.decisionCase.id,
    })
    expect(view).toEqual(saved)
    expect(
      view.alternatives.every((alternative) => !('providerOfferingRevisionId' in alternative)),
    ).toBe(true)
    const prices = proof.bindings.map(
      (binding) => catalog.entries.find((entry) => entry.id === binding.entryId)!.hourlyPerGpu,
    )
    expect(prices).toEqual(['6.88', '8.6', '16.5915'])
    findings.push({
      criterion: 'P01',
      status: 'PARTIAL',
      canonicalChain: 'PASS',
      catalogId: proof.catalogId,
      rawBytesHash: proof.rawBytesHash,
      byteLength: proof.rawBytes.byteLength,
      originalHourlyPrices: prices,
      syntheticGpuHours: '46720',
      distinctAlternativeRevisionIds: saved.alternatives.map((alternative) => alternative.id),
      bindings: rows,
      remaining: 'provider offering / independent price revision model absent',
    })
  })

  it('P03 partial canonical 공개 가격의 unknown 평가에는 0등급·자동순위를 만들지 않는다', async () => {
    const view = await f.create()
    const preview = await f.decisions.preview(f.context, {
      scope: f.scope,
      caseId: view.decisionCase.id,
      expectedCaseRevisionId: view.revision.id,
    })
    const results = preview.document.result.alternativeResults
    expect(results).toHaveLength(3)
    expect(
      results.every((row) => !('grade' in row) && !('assessmentScore' in row) && !('rank' in row)),
    ).toBe(true)
    expect(
      results.every((row) => !('providerAssessment' in row) && !('assessmentStatus' in row)),
    ).toBe(true)
    expect(results.every((row) => !row.claimEligibility.fullTca)).toBe(true)
    expect(view.alternatives.every((alternative) => alternative.qualityRatio === null)).toBe(true)
    expect(
      view.alternatives.every(
        (alternative) =>
          alternative.outcome.status === 'unknown' &&
          alternative.assumptions.some(
            (assumption) =>
              assumption.field === 'gpuHours' && assumption.statement.startsWith('46720'),
          ),
      ),
    ).toBe(true)
    findings.push({
      criterion: 'P03',
      status: 'PARTIAL',
      noGradeOrRank: 'PASS',
      results,
      remaining: 'explicit provider assessment unknown model absent',
    })
  })

  it('P06 partial 고정 실행·선택은 불변이며 처리권 회수 뒤 새 preview만 차단한다', async () => {
    const view = await f.create()
    const command = {
      scope: f.scope,
      caseId: view.decisionCase.id,
      expectedCaseRevisionId: view.revision.id,
    }
    const preview = await f.decisions.preview(f.context, command)
    const evaluation = await f.decisions.freeze(f.context, {
      ...command,
      previewFingerprint: preview.previewFingerprint,
      logicalCommandId: randomUUID(),
    })
    const manifest = evaluation.document.result.inputManifest
    expect(hash(canonicalJson(manifest))).toBe(evaluation.document.inputManifestHash)
    for (const alternative of view.alternatives) {
      expect(
        manifest.alternativeRevisions.find((fixed) => fixed.id === alternative.id),
      ).toMatchObject({ id: alternative.id, payloadHash: alternative.payloadHash })
      expect(alternative.evidence[0]).toEqual(
        f.publicProof.bindings.find(
          (binding) => binding.ref.revisionId === alternative.evidence[0]!.revisionId,
        )!.ref,
      )
    }
    const selection = await f.decisions.record(f.context, {
      ...command,
      logicalCommandId: randomUUID(),
      evaluationRunId: evaluation.id,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'select',
      selectedAlternativeRevisionId: view.alternatives[0]!.id,
      reason: '합성 시연 선택; 실제 승인 아님',
      conditions: [],
    })
    expect(selection).not.toHaveProperty('approvalStatus')
    expect(Object.keys(manifest)).not.toContain('operationalAssessmentRevisionIds')
    expect(Object.keys(manifest)).not.toContain('priceRevisionIds')
    const before = hash(canonicalJson(evaluation.document))
    const binding = f.publicProof.bindings[0]!
    const revoked = fixedEvidenceRevision({
      ...binding.rights,
      id: randomUUID(),
      parentRevisionId: binding.rights.id,
      revisionNo: 2,
      permissions: {
        ...binding.rights.permissions,
        process: 'denied' as const,
        internal_report: 'denied' as const,
      },
    })
    const rightsSaved = await f.dependencies.unitOfWork.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(
        { scope: 'public' },
        { revision: revoked, expectedRevisionId: binding.rights.id, expectedGeneration: 1 },
      ),
    )
    expect(rightsSaved).toBe(true)
    const restored = await f.decisions.readEvaluation(f.context, {
      scope: f.scope,
      caseId: view.decisionCase.id,
      evaluationRunId: evaluation.id,
    })
    expect(restored.document).toEqual(evaluation.document)
    expect(hash(canonicalJson(restored.document))).toBe(before)
    await expect(f.decisions.preview(f.context, command)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    const fixedAfter = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.evidence.readFixedEvidenceBinding(
        { scope: 'organization', ...f.scope },
        binding.evidence.id,
        binding.applicability.id,
        f.service.revision.id,
      ),
    )
    expect(fixedAfter!.rights).toEqual(binding.rights)
    expect(fixedAfter!.capture).toEqual(binding.capture)
    findings.push({
      criterion: 'P06',
      status: 'PARTIAL',
      fixedManifestAndCapture: 'PASS',
      currentProcessingRevocation: 'PASS',
      manifest,
      documentHashBefore: before,
      documentHashAfter: hash(canonicalJson(restored.document)),
      captureRightsId: binding.rights.id,
      currentRightsId: revoked.id,
      originalRawBytesHash: f.publicProof.rawBytesHash,
      evaluationId: evaluation.id,
      selection,
      remaining: 'provider assessment revision, independent price revision and approval absent',
    })
  })
})
