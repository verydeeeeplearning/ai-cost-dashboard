import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseCommercialContractRepository } from '@/infrastructure/db/repositories/enterprise-commercial-contract-repository'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import {
  computeInvestmentRevisionHash,
  investmentJson,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { EnterpriseApplicabilityRevision } from '@/domain/enterprise/evidence-source'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { USER_ID } from '../../../support/platform-db'
import {
  evidenceAvailable,
  evidenceBytes,
  evidenceCapture,
  evidenceIdentity,
  evidenceRevision,
  evidenceRights,
  evidenceSource,
  fixedEvidenceRevision,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'

async function canonicalQuote(fixture: Awaited<ReturnType<typeof createInvestmentFixture>>) {
  const context = { scope: 'organization' as const, ...fixture.scope, dataMode: 'demo' as const },
    identity = { ...fixture.identity, id: randomUUID(), dataMode: 'demo' as const },
    revisionId = randomUUID()
  const source = fixedEvidenceRevision({
    ...evidenceSource,
    context,
    sourceKind: 'commercial_contract' as const,
    sourceUnit: 'contract',
  })
  const rights = fixedEvidenceRevision({ ...evidenceRights, sourceKind: source.sourceKind })
  const capture = fixedEvidenceRevision({ ...evidenceCapture, context })
  const proof = fixedEvidenceRevision({
    ...evidenceRevision,
    context,
    provenance: { sourceKind: 'commercial_contract' as const, syntheticDependency: true },
    completeness: 'complete' as const,
  })
  const available = fixedEvidenceRevision({ ...evidenceAvailable, context })
  const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: EVIDENCE_TIME,
    createdBy: USER_ID,
    context,
    evidenceContext: context,
    evidenceRevisionId: proof.id,
    target: { type: 'commercial_contract', entityId: identity.id, revisionId },
    status: 'exact',
    reviewedAs: 'general_reference',
    differences: [],
    reason: '합성 견적 원문의 적용 범위를 검토한 fixture입니다.',
    reviewerId: USER_ID,
    reviewedAt: EVIDENCE_TIME,
  })
  const value: CommercialContractRevision = {
    ...fixture.scope,
    dataMode: 'demo',
    id: revisionId,
    entityId: identity.id,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: EVIDENCE_TIME,
    createdBy: USER_ID,
    name: '합성 견적',
    counterparty: '합성 공급자',
    status: 'quote',
    currency: 'KRW',
    effectivePeriod: fixture.period,
    publicPriceReleaseId: null,
    executedAt: null,
    renewalNoticeAt: null,
    renewalNoticeTimeZone: null,
    termination: 'unknown',
    recognitionPolicyRevisionId: null,
    paymentEvents: [],
    evidence: [
      {
        scope: 'organization',
        organizationId: fixture.scope.organizationId,
        dataMode: 'demo',
        dataType: 'commercial_contract',
        revisionId: proof.id,
        applicabilityRevisionId: applicability.id,
      },
    ],
  }
  const fixed = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
  await fixture.database.db.transaction(async (tx) => {
    const database = tx as unknown as PlatformDatabase,
      evidence = new DrizzleEnterpriseEvidenceRepository(database, true),
      contracts = new DrizzleEnterpriseCommercialContractRepository(
        database,
        true,
        evidence,
        () => EVIDENCE_TIME,
      )
    await contracts.insert(identity)
    await evidence.insertSource({ ...evidenceIdentity, context })
    await evidence.saveSourceRevision(context, {
      revision: source,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await evidence.saveRightsRevision(context, {
      revision: rights,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await evidence.saveSourceState(context, {
      revision: available,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await evidence.insertCapture(capture, evidenceBytes)
    await evidence.insertEvidence(proof)
    await evidence.insertApplicability(applicability)
    expect(
      await contracts.saveRevision(context, {
        revision: fixed,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
  })
  return { context, identity, rights, source, fixed, applicability }
}
describe('견적 쓰기 제한과 과거 고정 읽기 호환', () => {
  let fixture: Awaited<ReturnType<typeof createInvestmentFixture>>
  beforeEach(async () => {
    fixture = await createInvestmentFixture()
  })
  afterEach(async () => {
    await fixture?.database.close()
  })
  const snapshot = async (f: typeof fixture) =>
    (
      await f.database.client.query(`select
      (select count(*)::int from enterprise_commercial_contract_revisions) revisions,
      (select count(*)::int from enterprise_commercial_source_refs) refs,
      (select count(*)::int from enterprise_commercial_cash_events) cash,
      (select count(*)::int from audit_events) audits`)
    ).rows[0]
  it('같은 조직의 canonical quote는 저장되며 현재 process 권리 회수는 새 이용만 막는다', async () => {
    const q = await canonicalQuote(fixture)
    const reader = new DrizzleEnterpriseCommercialContractRepository(fixture.database.db)
    expect(await reader.getRevision(q.context, q.fixed.id)).toEqual(q.fixed)
    await reader.requireCurrentEvidence(q.context, q.fixed.id)
    const denied = fixedEvidenceRevision({
      ...q.rights,
      id: randomUUID(),
      parentRevisionId: q.rights.id,
      revisionNo: 2,
      permissions: { ...q.rights.permissions, process: 'denied' as const },
    })
    await fixture.database.db.transaction(async (tx) => {
      const repo = new DrizzleEnterpriseEvidenceRepository(tx as unknown as PlatformDatabase, true)
      expect(
        await repo.saveRightsRevision(q.context, {
          revision: denied,
          expectedRevisionId: q.rights.id,
          expectedGeneration: 1,
        }),
      ).toBe(true)
    })
    const before = await snapshot(fixture)
    await expect(reader.requireCurrentEvidence(q.context, q.fixed.id)).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
    expect(await reader.getRevision(q.context, q.fixed.id)).toEqual(q.fixed)
    expect(await snapshot(fixture)).toEqual(before)
  })
  it('조직 label만 있고 canonical 적용 binding이 없으면 quote를 저장하지 않는다', async () => {
    const q = await canonicalQuote(fixture)
    const value = {
      ...q.fixed,
      id: randomUUID(),
      parentRevisionId: q.fixed.id,
      revisionNo: 2,
      evidence: q.fixed.evidence.map((ref) => ({ ...ref, applicabilityRevisionId: randomUUID() })),
    }
    const before = await snapshot(fixture)
    await expect(
      fixture.database.db.transaction((tx) =>
        new DrizzleEnterpriseCommercialContractRepository(
          tx as unknown as PlatformDatabase,
          true,
        ).saveRevision(q.context, {
          revision: { ...value, payloadHash: computeInvestmentRevisionHash(value) },
          expectedRevisionId: q.fixed.id,
          expectedGeneration: 1,
        }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await snapshot(fixture)).toEqual(before)
    expect(
      await new DrizzleEnterpriseCommercialContractRepository(fixture.database.db).getRevision(
        q.context,
        q.fixed.id,
      ),
    ).toEqual(q.fixed)
  })
  it('구버전 public-only quote의 고정 값과 payload hash는 읽고 새 채택은 거절한다', async () => {
    const investments = new EnterpriseInvestments(fixture.dependencies)
    const saved = await investments.reviseContract(fixture.context, {
      scope: fixture.scope,
      fields: {
        name: '합성 legacy 가정',
        counterparty: '합성 공급자',
        status: 'hypothesis',
        currency: 'KRW',
        effectivePeriod: fixture.period,
        publicPriceReleaseId: null,
        executedAt: null,
        renewalNoticeAt: null,
        renewalNoticeTimeZone: null,
        termination: 'unknown',
        recognitionPolicyRevisionId: null,
        paymentEvents: [],
        evidence: [
          {
            scope: 'public',
            dataType: 'synthetic_fixture',
            revisionId: 'synthetic-calculator-default-v1',
            applicabilityRevisionId: 'legacy-reference',
          },
        ],
      },
    })
    const value = {
      ...saved.revision,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: saved.revision.id,
      status: 'quote' as const,
    }
    const legacy = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
    // 이전 버전이 허용했던 immutable payload를 격리 DB에 구성하며 제약을 끄지 않습니다.
    await fixture.database.client.query(
      `insert into enterprise_commercial_contract_revisions
      (id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,
      payload_hash,created_at,created_by,period_start,period_end,time_zone,currency,status,
      public_price_release_id,payload) values
      ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb)`,
      [
        legacy.id,
        legacy.organizationId,
        legacy.dataMode,
        legacy.entityId,
        legacy.revisionNo,
        legacy.parentRevisionId,
        legacy.schemaVersion,
        legacy.payloadHash,
        legacy.createdAt,
        legacy.createdBy,
        legacy.effectivePeriod.start,
        legacy.effectivePeriod.end,
        legacy.effectivePeriod.timeZone,
        legacy.currency,
        legacy.status,
        legacy.publicPriceReleaseId,
        JSON.stringify(investmentJson(legacy)),
      ],
    )
    const reader = new DrizzleEnterpriseCommercialContractRepository(fixture.database.db)
    const before = await fixture.database.client.query(
      'select payload,payload_hash from enterprise_commercial_contract_revisions where id=$1',
      [legacy.id],
    )
    expect(await reader.getRevision(fixture.scope, legacy.id)).toEqual(legacy)
    expect(
      (
        await investments.read(
          fixture.context,
          {
            scope: fixture.scope,
            entityId: legacy.entityId,
            revisionId: legacy.id,
          },
          'contract',
        )
      ).revision,
    ).toEqual(legacy)
    await expect(reader.requireCurrentEvidence(fixture.scope, legacy.id)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    expect(await reader.getRevision(fixture.scope, legacy.id)).toEqual(legacy)
    expect(
      (
        await investments.read(
          fixture.context,
          {
            scope: fixture.scope,
            entityId: legacy.entityId,
            revisionId: legacy.id,
          },
          'contract',
        )
      ).revision,
    ).toEqual(legacy)
    expect(
      (
        await fixture.database.client.query(
          'select payload,payload_hash from enterprise_commercial_contract_revisions where id=$1',
          [legacy.id],
        )
      ).rows,
    ).toEqual(before.rows)
  })
})
