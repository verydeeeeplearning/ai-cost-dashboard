import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseCommercialContractRepository } from '@/infrastructure/db/repositories/enterprise-commercial-contract-repository'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { USER_ID } from '../../../support/platform-db'
import { DrizzleEnterprisePortfolioRepository } from '@/infrastructure/db/repositories/enterprise-portfolio-repository'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import type { EnterpriseApplicabilityRevision } from '@/domain/enterprise/evidence-source'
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

describe('합성 가정 계약의 고정 저장', () => {
  let fixture: Awaited<ReturnType<typeof createInvestmentFixture>>
  beforeEach(async () => {
    fixture = await createInvestmentFixture()
  })
  afterEach(async () => fixture?.database.close())
  it('선납300만·다음100만 원을 가정 지급으로 보존하며 공개 근거로 체결하지 않는다', async () => {
    const identity = { ...fixture.identity, id: randomUUID(), dataMode: 'demo' as const },
      revisionId = randomUUID(),
      evidence = {
        scope: 'public' as const,
        dataType: 'synthetic_fixture' as const,
        revisionId: 'synthetic-contract-v1',
        applicabilityRevisionId: 'hypothesis-policy-v1',
      }
    const value: CommercialContractRevision = {
      ...identity,
      id: revisionId,
      entityId: identity.id,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      name: '합성 지원 계약',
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
      paymentEvents: ['3000000', '1000000'].map((amount, index) => ({
        organizationId: identity.organizationId,
        dataMode: identity.dataMode,
        id: `synthetic-payment-${index}`,
        at: index === 0 ? fixture.period.start : '2027-01-01T00:00:00Z',
        amount: Money.of(Decimal.parse(`-${amount}`), 'KRW'),
        kind: 'payment',
        paymentStatus: 'due',
        confidence: 'hypothesis',
        originRevision: { entityId: identity.id, revisionId },
        evidence: [evidence],
      })),
      evidence: [evidence],
    }
    // identity 전용 필드를 고정 개정 payload에 섞지 않습니다.
    const {
      currentRevisionId: _head,
      generation: _generation,
      updatedAt: _updated,
      archivedAt: _archived,
      ...fields
    } = value as CommercialContractRevision & typeof identity
    void [_head, _generation, _updated, _archived]
    const fixed = { ...fields, payloadHash: computeInvestmentRevisionHash(fields) }
    await fixture.database.db.transaction(async (tx) => {
      const repository = new DrizzleEnterpriseCommercialContractRepository(
        tx as unknown as PlatformDatabase,
        true,
      )
      await repository.insert(identity)
      expect(
        await repository.saveRevision(identity, {
          revision: fixed,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    const repository = new DrizzleEnterpriseCommercialContractRepository(fixture.database.db)
    expect(await repository.getRevision(identity, fixed.id)).toEqual(fixed)
    const executed = {
      ...fixed,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: fixed.id,
      status: 'executed' as const,
      executedAt: fixture.time,
    }
    await expect(
      fixture.database.db.transaction((tx) =>
        new DrizzleEnterpriseCommercialContractRepository(
          tx as unknown as PlatformDatabase,
          true,
        ).saveRevision(identity, {
          revision: { ...executed, payloadHash: computeInvestmentRevisionHash(executed) },
          expectedRevisionId: fixed.id,
          expectedGeneration: 1,
        }),
      ),
    ).rejects.toThrow()
    expect(
      (await fixture.database.client.query('select id from enterprise_commercial_cash_events'))
        .rows,
    ).toHaveLength(2)
    await expect(
      fixture.database.client.query(
        'update enterprise_commercial_cash_events set payment_status=$1',
        ['paid'],
      ),
    ).rejects.toThrow()
    const portfolioIdentity = { ...fixture.identity, id: randomUUID(), dataMode: 'demo' as const },
      allocationId = randomUUID()
    await fixture.database.db.transaction(async (tx) => {
      await new DrizzleEnterprisePortfolioRepository(
        tx as unknown as PlatformDatabase,
        true,
      ).insert(portfolioIdentity)
      await tx.execute(
        sql`insert into enterprise_budget_allocations (id,organization_id,data_mode,portfolio_id) values (${allocationId},${identity.organizationId},${identity.dataMode},${portfolioIdentity.id})`,
      )
    })
    await expect(
      fixture.database.client.query(
        'insert into enterprise_allocation_cash_refs (organization_id,data_mode,allocation_id,contract_revision_id,cash_event_id) values ($1,$2,$3,$4,$5)',
        [identity.organizationId, identity.dataMode, allocationId, fixed.id, 'synthetic-payment-0'],
      ),
    ).rejects.toThrow()
  })
  it('합성 견적의 원문·적용 판단을 같은 transaction에 고정하고 현재 철회는 새 이용만 막는다', async () => {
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
    const contracts = new DrizzleEnterpriseCommercialContractRepository(fixture.database.db)
    expect(await contracts.getRevision(context, revisionId)).toEqual(fixed)
    const withdrawn = fixedEvidenceRevision({
      ...available,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: available.id,
      state: 'withdrawn' as const,
      reasonCode: 'SYNTHETIC_QUOTE_WITHDRAWN',
    })
    await fixture.database.db.transaction(async (tx) =>
      new DrizzleEnterpriseEvidenceRepository(
        tx as unknown as PlatformDatabase,
        true,
      ).saveSourceState(context, {
        revision: withdrawn,
        expectedRevisionId: available.id,
        expectedGeneration: 1,
      }),
    )
    expect(await contracts.getRevision(context, revisionId)).toEqual(fixed)
    await expect(contracts.requireCurrentEvidence(context, revisionId)).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
  })
})
