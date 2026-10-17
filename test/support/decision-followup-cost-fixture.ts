import { randomUUID } from 'node:crypto'
import { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import { calculateDecisionServiceCostsV1 } from '@/application/enterprise/decision-service-costs-v1'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import type { createWorkSignalFixture } from './decision-work-signal-store'
import { USER_ID } from './platform-db'

/** 고정 사용료 원천을 기존 projection으로 판독합니다. 전체 TCA를 채웠다고 주장하지 않습니다. */
export async function seedDecisionFollowupCostFixture(
  f: Awaited<ReturnType<typeof createWorkSignalFixture>>,
  context: RequestContext,
  period: EnterprisePeriod,
) {
  const scope = f.bootstrap.scope
  const inputs = await new ReadDecisionServiceInputs(f.deps).execute(context, {
    scope,
    serviceId: f.serviceId,
    period,
  })
  const reportedInputs = {
    ...inputs,
    entries: inputs.entries.filter(
      (entry) => entry.fact?.kind !== 'billing' || !entry.fact.data.estimated,
    ),
  }
  const draft = await calculateDecisionServiceCostsV1(
    reportedInputs,
    { currency: 'KRW', recognitionBasis: 'period_cost' },
    context,
    f.deps.hasher,
  )
  const source = draft.ledger.lines.find(
    (line) => line.originalAmount.status === 'calculated' && line.sourceDecisionFact,
  )
  if (!source || source.originalAmount.status !== 'calculated')
    throw new Error('고정된 양수 사용료 원천이 필요합니다.')
  const amount = source.originalAmount.value
  const createdAt = context.now.toISOString()
  const meta = () => ({
    ...scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt,
    createdBy: USER_ID,
  })
  const save = async (actual: boolean) => {
    const rawBoundary: CostBoundaryRevision = {
      ...draft.boundary,
      ...meta(),
      categoryScope: draft.boundary.categoryScope.map((category) => ({
        ...category,
        status: category.categoryId === source.categoryId ? 'included' : 'excluded',
        reason:
          category.categoryId === source.categoryId ? null : '합성 고정 사용료 비교 범위 밖입니다.',
      })),
      expectedInputs: [
        { key: source.sourceLineKey, categoryId: source.categoryId, required: true },
      ],
    }
    const boundary = { ...rawBoundary, payloadHash: computeTcaRevisionHash(rawBoundary) }
    const { sourceDecisionFact: _fact, ...withoutFact } = source
    const rawLine: CostLineRevision = actual
      ? {
          ...source,
          ...meta(),
          schemaVersion: source.schemaVersion,
          boundaryRevisionId: boundary.id,
        }
      : {
          ...withoutFact,
          ...meta(),
          boundaryRevisionId: boundary.id,
          economicEventId: randomUUID(),
          origin: 'manual_assumption',
          provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
          evidenceLevel: 'assumed',
          originalAmount: calculatedCost(
            Money.of(amount.amount.plus(Decimal.parse('1000000')), amount.currency),
          ),
        }
    const line = { ...rawLine, payloadHash: computeTcaRevisionHash(rawLine) }
    const rawLedger: CostLedgerRevision = {
      ...meta(),
      boundaryRevisionId: boundary.id,
      lines: [line],
    }
    const ledger = { ...rawLedger, payloadHash: computeTcaRevisionHash(rawLedger) }
    await f.evidenceUnitOfWork.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...scope,
        id: ledger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt,
        updatedAt: createdAt,
        createdBy: USER_ID,
      })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      await tx.costLedgers.insertCostLineRevision(line)
      if (
        !(await tx.costLedgers.saveLedgerRevision(scope, {
          revision: ledger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('합성 비교 원장 저장 충돌입니다.')
    })
    return { boundary, ledger }
  }
  const adjusted = await save(false),
    actual = await save(true)
  return {
    adjusted,
    actual,
    expectedActual: amount.amount.toString(),
    expectedAdjusted: amount.amount.plus(Decimal.parse('1000000')).toString(),
  }
}
