import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type {
  EnterpriseApplicabilityRevision,
  EnterpriseEvidenceCaptureRevision,
  EnterpriseEvidenceContext,
  EnterpriseEvidenceRevision,
  EnterpriseEvidenceSourceRevision,
  EnterpriseSourceStateRevision,
} from '@/domain/enterprise/evidence-source'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import { gpuPriceCatalogSchema } from '@/infrastructure/reference-data/gpu-price-catalog-schema'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { createProviderFullOracleFixture } from './enterprise-evidence-provider-full-oracle'
import { fixedEvidenceRevision } from './enterprise-evidence'

export const D4_PUBLIC_CATALOG_PATH = 'src/infrastructure/reference-data/gpu-prices/2026-10.json'
export const D4_PUBLIC_RIGHTS_FIXTURE_LOCATION =
  'document:synthetic-public-catalog-rights-test-only'
const publicContext: EnterpriseEvidenceContext = { scope: 'public' }

export interface D4ProviderPublicBinding {
  readonly entryId: string
  readonly catalogId: string
  readonly originalPublicSourceLocation: string
  readonly originalAsOf: string
  readonly originalRights: 'unconfirmed'
  readonly rightsSetting: 'synthetic_test_only'
  readonly ref: EnterpriseEvidenceRef
  readonly source: EnterpriseEvidenceSourceRevision
  readonly rights: EnterpriseSourceRightsRevision
  readonly state: EnterpriseSourceStateRevision
  readonly capture: EnterpriseEvidenceCaptureRevision
  readonly evidence: EnterpriseEvidenceRevision
  readonly applicability: EnterpriseApplicabilityRevision
}

/**
 * 기존 opaque catalog fixture는 그대로 둔다. 이 별도 fixture는 실제 고정 JSON 바이트를
 * E02 저장소에 보존하고 합성 조직 업무에 적용한다. 이용권 설정·actor·업무·GPU-hours는
 * 합성 시험 조건이며, 공개 원문의 실제 이용권을 확인했다고 주장하지 않는다.
 */
export async function createD4ProviderPublicFixture() {
  const f = await createProviderFullOracleFixture()
  try {
    const rawBytes = new Uint8Array(await readFile(resolve(D4_PUBLIC_CATALOG_PATH)))
    const catalog = gpuPriceCatalogSchema.parse(JSON.parse(new TextDecoder().decode(rawBytes)))
    const rawBytesHash = createHash('sha256').update(rawBytes).digest('hex')
    const reader = new BundledEnterprisePublicEvidenceReader()
    const bindings: D4ProviderPublicBinding[] = []
    const applicabilityContext: EnterpriseEvidenceContext = {
      scope: 'organization',
      ...f.scope,
    }
    const metadata = () => ({
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: f.time,
      createdBy: f.context.actor.kind === 'user' ? f.context.actor.userId : '',
    })
    for (const candidate of f.fields.candidates) {
      const entry = catalog.entries.find((value) => value.id === candidate.key)
      if (!entry || entry.source !== 'public_list') throw new Error('고정 공개 요금 항목 필요')
      const original = await reader.readFixed({
        kind: 'gpu_price',
        revisionId: catalog.catalogId,
        entryId: entry.id,
      })
      if (!original || original.rights !== 'unconfirmed')
        throw new Error('원래 공개자료의 미확인 이용권 메타데이터 필요')
      const source: EnterpriseEvidenceSourceRevision = fixedEvidenceRevision({
        ...metadata(),
        context: publicContext,
        sourceKind: 'official_price',
        publisher: entry.provider + ' 공개 요금의 고정 카탈로그 항목',
        sourceLocation: 'document:' + catalog.catalogId + '.' + entry.id,
        accessMethod: 'upload',
        sourceUnit: 'USD/gpu_hour',
        sourceSchemaVersion: original.parserVersion,
        catalogSourceId: null,
      })
      const rights: EnterpriseSourceRightsRevision = fixedEvidenceRevision({
        ...metadata(),
        sourceRevisionId: source.id,
        sourceKind: 'official_price',
        checkedAt: f.time,
        evidenceLocation: D4_PUBLIC_RIGHTS_FIXTURE_LOCATION,
        permissions: {
          read: 'allowed',
          store: 'allowed',
          process: 'allowed',
          internal_report: 'allowed',
          external_report: 'unconfirmed',
          redistribute: 'unconfirmed',
        },
        validFrom: null,
        validUntil: null,
        attribution: entry.provider + '; ' + catalog.catalogId + '; ' + entry.sourceRef,
        restrictions: [
          '합성 로컬 시험의 권리 설정이며 공개 원문의 실제 이용권 확인이 아닙니다.',
          '기존 BundledEnterprisePublicEvidenceReader의 rights=unconfirmed는 그대로입니다.',
        ],
      })
      const state: EnterpriseSourceStateRevision = fixedEvidenceRevision({
        ...metadata(),
        context: publicContext,
        sourceRevisionId: source.id,
        state: 'available',
        replacementRevisionId: null,
        reasonCode: 'SYNTHETIC_LOCAL_CATALOG_CAPTURE',
      })
      const capture: EnterpriseEvidenceCaptureRevision = fixedEvidenceRevision({
        ...metadata(),
        context: publicContext,
        sourceRevisionId: source.id,
        rightsRevisionId: rights.id,
        capture: {
          mode: 'stored',
          sourceLocation: source.sourceLocation,
          storageLocation: 'native:' + rawBytesHash,
          bodyStored: true,
          rawBytesHash,
          capturedAt: f.time,
          mimeType: 'application/json',
          encoding: 'UTF-8',
          byteLength: rawBytes.byteLength,
        },
        storage: { kind: 'native' },
      })
      const evidence: EnterpriseEvidenceRevision = fixedEvidenceRevision({
        ...metadata(),
        context: publicContext,
        sourceRevisionId: source.id,
        captureRevisionId: capture.id,
        rightsRevisionId: rights.id,
        provenance: { sourceKind: 'official_price', syntheticDependency: false },
        obtainedBy: 'reported',
        method:
          '배포된 고정 JSON ' +
          D4_PUBLIC_CATALOG_PATH +
          '; catalogId=' +
          catalog.catalogId +
          '; entryId=' +
          entry.id +
          '; originalSourceRef=' +
          entry.sourceRef +
          '; 외부 원문을 새로 조회하지 않음',
        population: entry.provider + ' ' + entry.product,
        measurementBoundary: '고정 공개 GPU 임대 요금; 원문 기준일 ' + entry.asOf,
        originalUnit: 'USD/gpu_hour',
        completeness: 'partial',
        missingScope: original.missingScope,
        referenceRevisionId: null,
      })
      const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
        ...metadata(),
        context: applicabilityContext,
        evidenceContext: publicContext,
        evidenceRevisionId: evidence.id,
        target: {
          type: 'business_service',
          entityId: f.service.service.id,
          revisionId: f.service.revision.id,
        },
        status: 'approximate',
        reviewedAs: 'general_reference',
        differences: [
          '46720 GPU-hours는 실제 고객 사용량이 아닌 합성 시나리오 입력입니다.',
          original.missingScope,
          '현재 fixture의 업무 기간과 원문 가격 기준일은 같다고 단언하지 않습니다.',
        ],
        reason: '합성 조직 업무에서 고정 공개 요금을 참고하는 로컬 시험입니다.',
        reviewerId: metadata().createdBy,
        reviewedAt: f.time,
      })
      await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
        await tx.evidence.insertSource({
          context: publicContext,
          id: source.entityId,
          currentRevisionId: null,
          generation: 0,
          createdAt: f.time,
          updatedAt: f.time,
          createdBy: source.createdBy,
        })
        if (
          !(await tx.evidence.saveSourceRevision(publicContext, {
            revision: source,
            expectedRevisionId: null,
            expectedGeneration: 0,
          })) ||
          !(await tx.evidence.saveRightsRevision(publicContext, {
            revision: rights,
            expectedRevisionId: null,
            expectedGeneration: 0,
          })) ||
          !(await tx.evidence.saveSourceState(publicContext, {
            revision: state,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }))
        )
          throw new Error('신규 fixture 사슬의 CAS 저장 실패')
        await tx.evidence.insertCapture(capture, rawBytes)
        await tx.evidence.insertEvidence(evidence)
        await tx.evidence.insertApplicability(applicability)
      })
      bindings.push({
        entryId: entry.id,
        catalogId: catalog.catalogId,
        originalPublicSourceLocation: entry.sourceRef,
        originalAsOf: entry.asOf,
        originalRights: 'unconfirmed',
        rightsSetting: 'synthetic_test_only',
        ref: {
          scope: 'public',
          dataType: 'official_price',
          revisionId: evidence.id,
          applicabilityRevisionId: applicability.id,
        },
        source,
        rights,
        state,
        capture,
        evidence,
        applicability,
      })
    }
    const fields: DecisionCaseFieldsDto = {
      ...f.fields,
      candidates: f.fields.candidates.map((candidate) => ({
        ...candidate,
        assumptions: [
          ...candidate.assumptions,
          { field: 'publicPriceCatalogId', statement: catalog.catalogId },
        ],
        evidence: [bindings.find((binding) => binding.entryId === candidate.key)!.ref],
      })),
    }
    const create = () =>
      f.decisions.create(f.context, {
        scope: f.scope,
        fields,
        logicalCommandId: randomUUID(),
      })
    return {
      ...f,
      originalFields: f.fields,
      fields,
      create,
      publicProof: { catalogId: catalog.catalogId, rawBytes, rawBytesHash, bindings },
    }
  } catch (error) {
    await f.database.close()
    throw error
  }
}
