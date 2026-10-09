import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  DecisionCaseViewDto,
  DecisionPreviewDto,
} from '@/application/enterprise/dtos/decisions'
import type { DecisionEvaluationViewDto } from '@/application/enterprise/dtos/decision-commands'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { PlatformErrorCode } from '@/application/platform/platform-errors'
import { ERROR_RESPONSES } from '@/infrastructure/http/responses'
import {
  enterpriseEvidenceRefSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  createEvidenceCorrectionProviderHttpFixture,
  correctionProviderHash,
} from '../../../support/evidence-correction-provider-http'

const findings: Record<string, unknown>[] = []

describe('공개 자료 metadata ID와 E02 UUID binding의 HTTP 계약 대조', () => {
  let f: Awaited<ReturnType<typeof createEvidenceCorrectionProviderHttpFixture>>
  beforeAll(async () => {
    f = await createEvidenceCorrectionProviderHttpFixture()
  })

  afterAll(async () => {
    const label = process.env.EVIDENCE_CORRECTION_PROVIDER_RUN_ID ?? 'unlabeled'
    if (!/^[A-Za-z0-9._-]+$/.test(label)) throw new Error('로컬 실행 label 형식 필요')
    const directory = enterpriseTestArtifactDirectory('evidence-correction-provider')
    await mkdir(directory, { recursive: true })
    try {
      await writeFile(
        resolve(directory, 'findings.json'),
        JSON.stringify(
          {
            executionHead: process.env.EVIDENCE_CORRECTION_EXECUTION_HEAD ?? 'unrecorded',
            adapter:
              'actual typed createEnterpriseDecisionRoutes + Promise params Request adapter + migrated PGlite + production UoW/repositories',
            publicOriginal:
              'actual immutable src/infrastructure/reference-data/gpu-prices/2026-10.json',
            synthetic: [
              'actor',
              'organization/service',
              '46720 GPU-hours',
              'allowed rights',
              'logical capture clock',
            ],
            customerConnection: 'deferred',
            originalProviderClassification: f?.originalReferenceClassification ?? null,
            observations: findings,
            httpResponses: f?.responses ?? [],
            actualSanitizedRouteLogs: f?.logs ?? [],
            limitation: 'no native PostgreSQL, real Next TCP, customer auth or operations data',
          },
          null,
          2,
        ) + '\n',
      )
    } finally {
      await f?.database.close()
    }
  })

  it('canonical positive HTTP create/read/preview/freeze는 같은 공개 원문·고정 사슬을 보존한다', async () => {
    const beforeProof = await f.fixedProof()
    const createKey = randomUUID()
    const body = { dataMode: f.scope.dataMode, ...f.fields }
    const created = await f.request('casesCreate', f.basePath, undefined, 'POST', body, createKey)
    expect(created.status).toBe(201)
    expect(created.headers.get('Cache-Control')).toBe('private, no-store')
    const view = created.body as DecisionCaseViewDto
    expect(view.alternatives).toHaveLength(3)
    expect(new Set(view.alternatives.map((alternative) => alternative.id)).size).toBe(3)
    expect(view.alternatives.map((alternative) => alternative.evidence[0])).toEqual(
      f.fields.candidates.map((candidate) => candidate.evidence[0]),
    )
    expect(
      view.alternatives.every((alternative) =>
        alternative.assumptions.some(
          (assumption) =>
            assumption.field === 'publicPriceCatalogId' &&
            assumption.statement === 'gpu-prices-2026-10',
        ),
      ),
    ).toBe(true)
    const caseId = view.decisionCase.id
    const params = { organizationId: f.scope.organizationId, caseId }
    const path = f.basePath + '/' + caseId
    const saved = await f.businessSnapshot()
    const replay = await f.request('casesCreate', f.basePath, undefined, 'POST', body, createKey)
    expect(replay.status).toBe(201)
    expect(replay.body).toEqual(view)
    expect((await f.businessSnapshot()).hash).toBe(saved.hash)
    const read = await f.request('caseRead', path + '?dataMode=' + f.scope.dataMode, params)
    expect(read.status).toBe(200)
    expect(read.body).toEqual(view)
    const evaluationBody = {
      dataMode: f.scope.dataMode,
      expectedCaseRevisionId: view.revision.id,
    }
    const preview = await f.request(
      'decisionPreview',
      path + '/evaluations/preview',
      params,
      'POST',
      evaluationBody,
    )
    expect(preview.status).toBe(200)
    const prepared = preview.body as DecisionPreviewDto
    expect(prepared.document.result.alternativeResults).toHaveLength(3)
    expect(
      prepared.document.result.alternativeResults.every(
        (result) => !result.claimEligibility.fullTca,
      ),
    ).toBe(true)
    const freeze = await f.request('decisionFreeze', path + '/evaluations', params, 'POST', {
      ...evaluationBody,
      previewFingerprint: prepared.previewFingerprint,
    })
    expect(freeze.status).toBe(201)
    const evaluation = freeze.body as DecisionEvaluationViewDto
    expect(evaluation.document).toEqual(prepared.document)
    for (const alternative of view.alternatives)
      expect(
        evaluation.document.result.inputManifest.alternativeRevisions.find(
          (fixed) => fixed.id === alternative.id,
        ),
      ).toMatchObject({ id: alternative.id, payloadHash: alternative.payloadHash })
    const restored = await f.request(
      'decisionEvaluationRead',
      path + '/evaluations/' + evaluation.id + '?dataMode=' + f.scope.dataMode,
      { ...params, evaluationRunId: evaluation.id },
    )
    expect(restored.status).toBe(200)
    expect((restored.body as DecisionEvaluationViewDto).document).toEqual(evaluation.document)
    const afterProof = await f.fixedProof()
    expect(afterProof).toEqual(beforeProof)
    expect(afterProof.originalJsonRawBytesHash).toBe(
      '24d26cb0bfd7282708d41b7d1b846a34baa3f3212c69212697065a991385c6e2',
    )
    for (const proof of afterProof.bindings) {
      expect(proof.binding).not.toBeNull()
      expect(proof.binding!.source.context).toEqual({ scope: 'public' })
      expect(proof.binding!.evidence.provenance).toEqual({
        sourceKind: 'official_price',
        syntheticDependency: false,
      })
      expect(proof.rawBytesHash).toBe(afterProof.originalJsonRawBytesHash)
      expect(proof.byteLength).toBe(56129)
      expect(proof.originalRights).toBe('unconfirmed')
      expect(proof.rightsSetting).toBe('synthetic_test_only')
      expect(proof.binding!.rights.evidenceLocation).toBe(
        'document:synthetic-public-catalog-rights-test-only',
      )
      expect(proof.binding!.applicability.context).toEqual({
        scope: 'organization',
        ...f.scope,
      })
      expect(proof.binding!.applicability.target).toEqual({
        type: 'business_service',
        entityId: f.service.service.id,
        revisionId: f.service.revision.id,
      })
    }
    findings.push({
      name: 'canonical HTTP positive control',
      status: 'PASS',
      statuses: {
        create: created.status,
        replay: replay.status,
        read: read.status,
        preview: preview.status,
        freeze: freeze.status,
        fixedEvaluationRead: restored.status,
      },
      fixedProofBefore: beforeProof,
      fixedProofAfter: afterProof,
      evaluationRunId: evaluation.id,
      resultHash: evaluation.document.resultHash,
      inputManifestHash: evaluation.document.inputManifestHash,
      manifestHashRecomputed: correctionProviderHash(
        canonicalJson(evaluation.document.result.inputManifest),
      ),
      providerCriteria:
        'P01/P03/P06 remain PARTIAL; no new provider offering/assessment/price/approval model',
    })
  })

  async function reject(
    name: string,
    ref: EnterpriseEvidenceRef,
    syntaxAllowed: boolean,
    allowedStatuses: readonly number[],
    allowedCodes: readonly PlatformErrorCode[],
  ) {
    expect(enterpriseEvidenceRefSchema.safeParse(ref).success).toBe(syntaxAllowed)
    const before = await f.businessSnapshot()
    const logStart = f.logs.length
    const result = await f.request('casesCreate', f.basePath, undefined, 'POST', {
      dataMode: f.scope.dataMode,
      ...f.fieldsWith(ref),
    })
    const after = await f.businessSnapshot()
    const error = result.body as {
      code?: PlatformErrorCode
      requestId?: string
      retryable?: boolean
    }
    const routeLogs = f.logs.slice(logStart)
    const passed =
      allowedStatuses.includes(result.status) &&
      error.code !== undefined &&
      allowedCodes.includes(error.code) &&
      before.hash === after.hash
    findings.push({
      name,
      status: passed ? 'PASS' : 'FAIL',
      reference: ref,
      inputFormat: syntaxAllowed ? 'syntax allowed' : 'syntax rejected',
      idEncoding: {
        revisionId: enterpriseUuidSchema.safeParse(ref.revisionId).success
          ? 'uuid'
          : 'non_uuid_public_string',
        applicabilityRevisionId: enterpriseUuidSchema.safeParse(ref.applicabilityRevisionId).success
          ? 'uuid'
          : 'non_uuid_public_string',
      },
      semantics: 'unregistered source/applicability identifier; not a valid canonical binding',
      expected: { statuses: allowedStatuses, codes: allowedCodes },
      actual: {
        status: result.status,
        error: result.body,
        sanitizedRouteLogs: routeLogs,
        sqlstates: routeLogs.flatMap((entry) =>
          typeof entry.dbCode === 'string' ? [entry.dbCode] : [],
        ),
      },
      businessAndAuditHashBefore: before.hash,
      businessAndAuditHashAfter: after.hash,
      unchangedBusinessAndAudit: before.hash === after.hash,
    })
    expect.soft(allowedStatuses).toContain(result.status)
    expect.soft(allowedCodes).toContain(error.code)
    expect.soft(error.requestId).toEqual(expect.any(String))
    expect.soft(error.retryable).toBe(false)
    expect.soft(error.code && ERROR_RESPONSES[error.code].status).toBe(result.status)
    expect(after.hash).toBe(before.hash)
  }

  it('RED opaque catalogId/manual-fixed-catalog-reference에는 선언된 404/422를 반환한다', async () => {
    await reject(
      'original opaque public catalog + unregistered manual applicability',
      f.originalFields.candidates[0]!.evidence[0]!,
      true,
      [404, 422],
      ['NOT_FOUND', 'VALIDATION_FAILED'],
    )
  })

  it('RED 실제 evidence UUID라도 미등록 manual-fixed-catalog-reference에는 선언된 404/422를 반환한다', async () => {
    await reject(
      'canonical public evidence + unregistered manual applicability',
      {
        ...f.publicProof.bindings[0]!.ref,
        applicabilityRevisionId: 'manual-fixed-catalog-reference',
      },
      true,
      [404, 422],
      ['NOT_FOUND', 'VALIDATION_FAILED'],
    )
  })

  it('등록 적용 UUID와 불일치하는 공개 text source는 NOT_FOUND 404로 거부한다', async () => {
    await reject(
      'unknown public source text + registered applicability UUID',
      { ...f.publicProof.bindings[0]!.ref, revisionId: 'gpu-prices-not-registered' },
      true,
      [404],
      ['NOT_FOUND'],
    )
  })

  it('공백을 포함한 공개 적용 ID는 HTTP schema에서 VALIDATION_FAILED 422으로 거부한다', async () => {
    await reject(
      'invalid public applicability syntax',
      {
        ...f.publicProof.bindings[0]!.ref,
        applicabilityRevisionId: 'manual fixed catalog reference',
      },
      false,
      [422],
      ['VALIDATION_FAILED'],
    )
  })
})
