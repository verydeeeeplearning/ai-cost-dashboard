import { randomUUID } from 'node:crypto'
import type { createInvestmentFixture } from './enterprise-investments'
import { USER_ID } from './platform-db'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { RecordEnterpriseApplicability } from '@/application/enterprise/use-cases/record-applicability'

/** 합성 publisher 초기 자격으로 정상 E02 명령을 실행합니다. 실제 공개 자료의 이용권을 확정하지 않습니다. */
export async function prepareSyntheticBaselineMappingProof(
  f: Awaited<ReturnType<typeof createInvestmentFixture>>,
) {
  await f.database.client.query(
    "insert into platform_roles (user_id,role,source,granted_by) values ($1,'price_publisher','admin',$1) on conflict do nothing",
    [USER_ID],
  )
  const catalog = (
    await f.database.client.query<{ id: string }>(
      "select id from reference_revisions where scope_key='public' order by id limit 1",
    )
  ).rows[0]
  if (!catalog) throw new Error('고정 합성 기간 해석의 catalog target이 필요합니다.')
  const deps = {
    uow: f.dependencies.unitOfWork,
    clock: { now: () => f.time },
    ids: f.dependencies.ids,
    hasher: f.dependencies.hasher,
  }
  const context = { scope: 'public' as const }
  return f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
    const text =
      '합성 시연의 프로젝트 예산 기간 해석입니다. 원본 예산을 다시 승인하거나 실계약·지급·고객 자료로 주장하지 않습니다.'
    const bytes = new TextEncoder().encode(text),
      rawBytesHash = await deps.hasher.sha256Hex(text),
      location = 'document:synthetic-baseline-period:' + randomUUID()
    const { source } = await new ReviseEnterpriseEvidence(deps).execute(
      f.context.actor,
      context,
      {
        sourceId: null,
        expected: { revisionId: null, generation: 0 },
        correction: null,
        fields: {
          sourceKind: 'user_assumption',
          publisher: '합성 기간 해석 fixture',
          sourceLocation: location,
          accessMethod: 'upload',
          sourceUnit: 'period',
          sourceSchemaVersion: 'synthetic-period/1',
          catalogSourceId: null,
        },
      },
      tx,
    )
    const rights = await new ReviewEnterpriseSourceRights(deps).execute(
      f.context.actor,
      context,
      source.id,
      {
        evidenceLocation: 'document:synthetic-internal-period-assumption-policy',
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
        attribution:
          '합성 작성자의 시연 가정입니다. 외부 공개 자료 license·고객 권리를 확인하지 않았습니다.',
        restrictions: ['SYNTHETIC_ONLY'],
      },
      { revisionId: null, generation: 0 },
      tx,
    )
    await new ChangeEnterpriseEvidenceState(deps).execute(
      f.context.actor,
      context,
      source.id,
      { state: 'available', reasonCode: 'SYNTHETIC_PERIOD_ASSUMPTION' },
      { revisionId: null, generation: 0 },
      tx,
    )
    const { evidence } = await new RecordEnterpriseEvidence(deps).execute(
      f.context.actor,
      context,
      {
        sourceRevisionId: source.id,
        rightsRevisionId: rights.id,
        capture: {
          mode: 'stored',
          sourceLocation: location,
          storageLocation: 'native:' + rawBytesHash,
          bodyStored: true,
          rawBytesHash,
          capturedAt: f.time,
          mimeType: 'text/plain',
          encoding: 'utf-8',
          byteLength: bytes.length,
        },
        storage: { kind: 'native' },
        fields: {
          obtainedBy: 'estimated',
          method: '합성 기간 해석의 고정 native 근거',
          population: '합성 프로젝트 예산',
          measurementBoundary: '실제 고객 미연결',
          originalUnit: 'period',
          completeness: 'complete',
          missingScope: null,
          referenceRevisionId: null,
          syntheticDependency: true,
        },
      },
      bytes,
      tx,
    )
    const applicability = await new RecordEnterpriseApplicability(deps).execute(
      f.context.actor,
      context,
      {
        evidenceContext: context,
        evidenceRevisionId: evidence.id,
        target: { type: 'catalog_reference', revisionId: catalog.id },
        status: 'approximate',
        reviewedAs: 'general_reference',
        differences: ['실제 계약·지급이나 검증된 공개 가격의 근거가 아닙니다.'],
        reason: '고정 catalog의 합성 시연 계산 기간을 명시적으로 해석한 가정입니다.',
      },
      tx,
    )
    return {
      scope: 'public' as const,
      dataType: 'user_assumption' as const,
      revisionId: evidence.id,
      applicabilityRevisionId: applicability.id,
    }
  })
}
