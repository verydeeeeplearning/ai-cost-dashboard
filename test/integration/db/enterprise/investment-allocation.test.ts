import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { DrizzleEnterpriseResourceRepository } from '@/infrastructure/db/repositories/enterprise-resource-repository'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import {
  computeInvestmentRevisionHash,
  investmentJson,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import type { ResourceAllocationRevision } from '@/domain/enterprise/resource-allocation-revision'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { USER_ID } from '../../../support/platform-db'

describe('원천·배부·미배분 고정 보존', () => {
  let fixture: Awaited<ReturnType<typeof createInvestmentFixture>>
  beforeEach(async () => {
    fixture = await createInvestmentFixture()
  })
  afterEach(async () => fixture?.database.close())
  it('300만 원의60%·30%·미배분10%와 정책 개정의 과거 원량을 보존한다', async () => {
    const service = await new BusinessServices(fixture.dependencies).create(fixture.context, {
      scope: fixture.scope,
      fields: {
        name: '두 번째 업무',
        purpose: '별도 업무',
        ownerRole: '운영',
        consumerScope: '고객',
        organizationalUnitId: null,
        effectivePeriod: fixture.period,
      },
    })
    const identity = { ...fixture.identity, id: randomUUID() },
      lineId = randomUUID(),
      value = {
        ...fixture.scope,
        id: randomUUID(),
        entityId: identity.id,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: fixture.time,
        createdBy: USER_ID,
        name: '합성 공통 기반',
        lifecycle: 'planned' as const,
        kind: 'support' as const,
        period: fixture.period,
        unit: 'person_minute' as const,
        populationId: 'support',
        capacity: null,
        currency: 'KRW',
        costLines: [
          {
            id: lineId,
            economicEventId: randomUUID(),
            sourceLineKey: 'synthetic-platform-cost',
            recognitionBasis: 'period_cost' as const,
            period: fixture.period,
            inclusion: 'included' as const,
            exclusionReason: null,
            includedInEconomicEventId: null,
            cost: calculatedCost(Money.of(Decimal.parse('3000000'), 'KRW')),
            provenance: { sourceKind: 'synthetic_fixture' as const, syntheticDependency: true },
          },
        ],
      }
    const pool = { ...value, payloadHash: computeInvestmentRevisionHash(value) },
      allocationIdentity = { ...fixture.identity, id: randomUUID() }
    const source = { poolRevisionId: pool.id, sourceCostLineId: lineId },
      revision: ResourceAllocationRevision = {
        ...fixture.scope,
        id: randomUUID(),
        entityId: allocationIdentity.id,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: fixture.time,
        createdBy: USER_ID,
        ...source,
        policy: { kind: 'fixed_ratio', minorUnit: '1' },
        recipients: [
          { serviceRevisionId: fixture.service.revision.id, weight: '0.6' },
          { serviceRevisionId: service.revision.id, weight: '0.3' },
        ],
      }
    const fixed = { ...revision, payloadHash: computeInvestmentRevisionHash(revision) }
    await fixture.database.db.transaction(async (tx) => {
      const repository = new DrizzleEnterpriseResourceRepository(
        tx as unknown as PlatformDatabase,
        true,
      )
      await repository.insert(identity)
      await repository.saveRevision(fixture.scope, {
        revision: pool,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repository.insertAllocation(allocationIdentity, source)
      expect(
        await repository.saveAllocationRevision(fixture.scope, {
          revision: fixed,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    const row = (
      await fixture.database.client.query<{ total_amount: string; unallocated_amount: string }>(
        'select total_amount,unallocated_amount from enterprise_resource_allocation_revisions',
      )
    ).rows[0]!
    expect(row).toEqual({ total_amount: '3000000', unallocated_amount: '300000' })
    expect(
      (
        await fixture.database.client.query<{ amount: string }>(
          'select amount from enterprise_resource_allocation_recipients order by amount::numeric',
        )
      ).rows,
    ).toEqual([{ amount: '900000' }, { amount: '1800000' }])
    const repository = new DrizzleEnterpriseResourceRepository(fixture.database.db)
    expect(await repository.getAllocationRevision(fixture.scope, fixed.id)).toEqual(fixed)
    await expect(
      fixture.database.db.transaction(async (tx) => {
        const next = { ...fixed, id: randomUUID(), revisionNo: 2, parentRevisionId: fixed.id }
        await tx.execute(
          sql`insert into enterprise_resource_allocation_revisions (id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,pool_revision_id,source_cost_line_id,total_amount,unallocated_amount,currency,unrounded_unallocated_numerator,unrounded_unallocated_denominator,payload) select ${next.id},organization_id,data_mode,entity_id,2,${fixed.id},1,${computeInvestmentRevisionHash(next)},created_at,created_by,pool_revision_id,source_cost_line_id,total_amount,unallocated_amount,currency,unrounded_unallocated_numerator,unrounded_unallocated_denominator,${JSON.stringify(investmentJson({ ...next, payloadHash: computeInvestmentRevisionHash(next) }))}::jsonb from enterprise_resource_allocation_revisions where id=${fixed.id}`,
        )
      }),
    ).rejects.toThrow('conserve source')
    await expect(
      fixture.database.client.query(
        'update enterprise_resource_allocation_recipients set amount=$1',
        ['0'],
      ),
    ).rejects.toThrow()
    expect(
      (await fixture.database.client.query('select id from enterprise_resource_cost_lines')).rows,
    ).toHaveLength(1)
  })
})
