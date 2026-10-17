import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import type { ObservationDependencies } from './observations'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { SyntheticCompanySettingsView } from '../dtos/synthetic-company-settings'
import type { calculateDecisionServiceCosts } from '../decision-service-costs'
import { enterpriseRevisionHash } from '../revision-hash'
import { TcaLedgerCommands } from '@/application/tca/ledger-commands'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import type { ReadDecisionServiceInputs } from './read-decision-service-inputs'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import { RecordEnterpriseEvidence } from './record-evidence'
import {
  DECISION_COST_SCOPE_BINDING_METHOD,
  DECISION_COST_SCOPE_BINDING_TAG,
  type DecisionCostScopeBinding,
} from '../dtos/decision-cost-scope-binding'

/** 원래 전체 원장을 보존하고 서버가 선언한 API 사용료 부분 범위만 별도로 고정합니다. */
export async function materializeSyntheticCompanyUsageComparison(
  d: ObservationDependencies & { evidence: EnterpriseEvidenceCommandDependencies },
  c: RequestContext,
  settings: SyntheticCompanySettingsView,
  draft: Awaited<ReturnType<typeof calculateDecisionServiceCosts>>,
  sources: Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>,
  tx: ObservationTransactionalPorts,
) {
  const pin = settings.settings,
    profile = pin.profile,
    plan = profile.usagePlan
  if (!plan || !profile.feedBinding || plan.currency !== draft.boundary.reportingCurrency)
    return null
  const period = draft.boundary.period,
    start = new Date(period.start),
    end = new Date(period.end)
  const months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth()
  if (
    months < 1 ||
    start.getUTCDate() !== end.getUTCDate() ||
    start.getUTCHours() !== end.getUTCHours() ||
    start.getUTCMinutes() !== end.getUTCMinutes() ||
    start.getUTCSeconds() !== end.getUTCSeconds() ||
    start.getUTCMilliseconds() !== end.getUTCMilliseconds()
  )
    return null
  const includedSourceIds = profile.measurementBinding ? [profile.feedBinding.sourceId] : undefined
  const sourceLines = draft.ledger.lines.filter(
    (line) =>
      line.categoryId === 'model_api' &&
      (!includedSourceIds ||
        (line.sourceDecisionFact &&
          includedSourceIds.includes(line.sourceDecisionFact.fact.sourceId))),
  )
  if (!sourceLines.length) return null
  const sourceIds = new Set(
    sourceLines.flatMap((line) =>
      line.sourceDecisionFact ? [line.sourceDecisionFact.fact.sourceId] : [],
    ),
  )
  const periodComplete =
    sourceIds.size > 0 &&
    [...sourceIds].every((id) =>
      sources.sources.some(
        (source) =>
          source.sourceId === id &&
          source.dataThrough !== null &&
          Date.parse(source.dataThrough) >= Date.parse(period.end) &&
          !source.hasMore,
      ),
    )
  const actor = await tx.currentAccess.requireWriteAccess({
    actor: c.actor,
    organizationId: pin.organizationId,
    action: 'enterprise.write',
  })
  const scope = { organizationId: pin.organizationId, dataMode: pin.dataMode }
  const scopeFields = {
    taxonomyVersion: draft.boundary.taxonomyVersion,
    taxPolicy: draft.boundary.taxPolicy,
    fxPolicyRevisionId: draft.boundary.fxPolicyRevisionId,
    allocationPolicyRevisionId: draft.boundary.allocationPolicyRevisionId,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: categoryId === 'model_api' ? ('included' as const) : ('excluded' as const),
      reason: categoryId === 'model_api' ? null : '합성 API 사용료 부분 비교에서 제외합니다.',
      ownerRole: 'enterprise-review',
    })),
  }
  const digest = await d.hasher.sha256Hex(
    canonicalJson({
      policy: plan.policyVersion,
      partialScope: plan.partialScope,
      inputHash: draft.view.inputHash,
      scopeFields,
      periodComplete,
      ...(includedSourceIds ? { includedSourceIds } : {}),
      settingsEvidenceRevisionId: settings.evidenceRevisionId,
    }),
  )
  const id = async (label: string, key = digest) => {
    const h = await d.hasher.sha256Hex(`${key}:${label}`)
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
  }
  const boundaryValue = {
    ...draft.boundary,
    ...scopeFields,
    id: await id('boundary'),
    entityId: await id('boundary-entity'),
    revisionNo: 1,
    parentRevisionId: null,
    payloadHash: '0'.repeat(64),
    createdAt: c.now.toISOString(),
    createdBy: actor.userId,
    expectedInputs: periodComplete
      ? []
      : [
          {
            key: 'PERIOD_NOT_OBSERVED_THROUGH_END',
            categoryId: 'model_api' as const,
            required: true,
          },
        ],
  }
  let boundary: CostBoundaryRevision = {
    ...boundaryValue,
    payloadHash: await enterpriseRevisionHash(boundaryValue, d.hasher),
  }
  const entities = new Map(
    await Promise.all(
      sourceLines.map(
        async (line, index) => [line.entityId, await id(`line-entity:${index}`)] as const,
      ),
    ),
  )
  if (
    sourceLines.some(
      (line) => line.includedInLineId !== null && !entities.has(line.includedInLineId),
    )
  )
    return null
  const lines = await Promise.all(
    sourceLines.map(async (line, index) => {
      const value = {
        ...line,
        id: await id(`line:${index}`),
        entityId: entities.get(line.entityId)!,
        includedInLineId:
          line.includedInLineId === null ? null : entities.get(line.includedInLineId)!,
        revisionNo: 1,
        parentRevisionId: null,
        boundaryRevisionId: boundary.id,
        payloadHash: '0'.repeat(64),
        createdAt: c.now.toISOString(),
        createdBy: actor.userId,
        tags: [...line.tags, `${DECISION_COST_SCOPE_BINDING_TAG}${await id('scope-proof')}`],
        assumptions: [...line.assumptions, `부분 범위: ${plan.partialScope}`],
      }
      return { ...value, payloadHash: await enterpriseRevisionHash(value, d.hasher) }
    }),
  )
  const ledgerValue = {
    ...draft.ledger,
    id: await id('ledger'),
    entityId: await id('ledger-entity'),
    revisionNo: 1,
    parentRevisionId: null,
    boundaryRevisionId: boundary.id,
    lines,
    payloadHash: '0'.repeat(64),
    createdAt: c.now.toISOString(),
    createdBy: actor.userId,
  }
  let actual: CostLedgerRevision = {
    ...ledgerValue,
    payloadHash: await enterpriseRevisionHash(ledgerValue, d.hasher),
  }
  const current = await tx.costLedgers.getLedger(scope, actual.entityId)
  if (!current) {
    await tx.costLedgers.insertLedger({
      ...scope,
      id: actual.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: c.now.toISOString(),
      updatedAt: c.now.toISOString(),
      createdBy: actor.userId,
    })
    await tx.costLedgers.insertBoundaryRevision(boundary)
    for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
    evaluateCostLedger(boundary, actual)
    if (
      !(await tx.costLedgers.saveLedgerRevision(scope, {
        revision: actual,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new PlatformError('REVISION_CONFLICT')
    const original = await tx.inputSnapshots?.getByLedger(scope, draft.ledger.id)
    if (!original || !tx.inputSnapshots) throw new PlatformError('INTEGRITY_VIOLATION')
    const proof: DecisionCostScopeBinding = {
      ...scope,
      format: 'ai-cost-dashboard/decision-cost-scope-binding',
      version: 1,
      serviceId: profile.serviceId,
      originalSnapshotLedgerRevisionId: original.ledgerRevisionId,
      originalSnapshotHash: original.payloadHash,
      derivedBoundaryRevisionId: boundary.id,
      derivedBoundaryHash: boundary.payloadHash,
      derivedLedgerRevisionId: actual.id,
      derivedLedgerHash: actual.payloadHash,
      settingsEvidenceRevisionId: settings.evidenceRevisionId,
      settingsEvidenceHash: settings.evidenceHash,
      settingsSourceRevisionId: settings.sourceRevisionId,
      profileHash: pin.profileHash,
      partialScope: plan.partialScope,
      periodComplete,
      ...(includedSourceIds ? { includedSourceIds } : {}),
      syntheticDependency: true,
    }
    const context = { scope: 'organization' as const, ...scope },
      text = canonicalJson(proof),
      bytes = new TextEncoder().encode(text),
      rawBytesHash = await d.hasher.sha256Hex(text)
    const rights = await tx.evidence.requireCurrentRights(
      context,
      settings.sourceRevisionId,
      ['read', 'store', 'process'],
      c.now.toISOString(),
    )
    const fixedSource = await tx.evidence.getSourceRevision(context, settings.sourceRevisionId)
    if (!fixedSource) throw new PlatformError('NOT_FOUND')
    const ordered = await Promise.all(
      ['scope-capture', 'scope-capture-entity', 'scope-proof', 'scope-proof-entity'].map((label) =>
        id(label),
      ),
    )
    let index = 0
    const recorded = await new RecordEnterpriseEvidence({
      ...d.evidence,
      clock: { now: () => c.now.toISOString() },
      ids: { next: () => ordered[index++] ?? d.ids.next() },
    }).execute(
      c.actor,
      context,
      {
        sourceRevisionId: settings.sourceRevisionId,
        rightsRevisionId: rights.id,
        capture: {
          mode: 'stored',
          sourceLocation: fixedSource.sourceLocation,
          storageLocation: `native:${rawBytesHash}`,
          bodyStored: true,
          rawBytesHash,
          capturedAt: c.now.toISOString(),
          mimeType: 'application/json',
          encoding: 'utf-8',
          byteLength: bytes.byteLength,
        },
        storage: { kind: 'native' },
        fields: {
          obtainedBy: 'estimated',
          method: DECISION_COST_SCOPE_BINDING_METHOD,
          population: profile.serviceId,
          measurementBoundary: canonicalJson({
            boundaryRevisionId: boundary.id,
            ledgerRevisionId: actual.id,
          }),
          originalUnit: 'cost_scope_binding',
          completeness: 'complete',
          missingScope: null,
          referenceRevisionId: null,
          syntheticDependency: true,
        },
      },
      bytes,
      tx,
    )
    if (recorded.evidence.id !== ordered[2]) throw new PlatformError('INTEGRITY_VIOLATION')
    await recordAuditEvent(
      { ...c, actor },
      {
        organizationId: scope.organizationId,
        action: 'enterprise.evidence.recorded',
        targetId: recorded.evidence.entityId,
        afterRevisionId: recorded.evidence.id,
        details: {
          revisionId: recorded.evidence.id,
          generation: 1,
          dataMode: scope.dataMode,
          reasonCode: 'SYNTHETIC_COST_SCOPE_BOUND',
        },
      },
      tx.audit,
    )
    await recordAuditEvent(
      { ...c, actor },
      {
        organizationId: pin.organizationId,
        action: 'enterprise.cost_ledger_revised',
        targetId: actual.entityId,
        afterRevisionId: actual.id,
        details: {
          revisionId: actual.id,
          generation: 1,
          dataMode: pin.dataMode,
          boundaryRevisionId: boundary.id,
          lineCount: lines.length,
        },
      },
      tx.audit,
    )
  } else {
    if (current.currentRevisionId !== actual.id || current.generation !== 1)
      throw new PlatformError('REVISION_CONFLICT')
    const stored = await tx.costLedgers.getLedgerRevision(scope, actual.id),
      storedBoundary = stored
        ? await tx.costLedgers.getBoundaryRevision(scope, stored.boundaryRevisionId)
        : null
    if (
      !stored ||
      !storedBoundary ||
      canonicalJson(storedBoundary.categoryScope) !== canonicalJson(scopeFields.categoryScope)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    actual = stored
    boundary = storedBoundary
  }
  await requireTcaLedgerReadAccess(tx, c, boundary, actual, d.hasher)
  const plannedKey = await d.hasher.sha256Hex(
    canonicalJson({ settings: settings.evidenceRevisionId, policy: plan, period, scopeFields }),
  )
  const plannedIds = await Promise.all(
    [
      'boundary',
      'boundary-entity',
      'line',
      'line-entity',
      'economic-event',
      'ledger',
      'ledger-entity',
    ].map((label) => id(label, plannedKey)),
  )
  let adjusted = await tx.costLedgers.getLedgerRevision(scope, plannedIds[5]!)
  if (!adjusted) {
    let index = 0
    const service = new TcaLedgerCommands({
      ...d,
      currentAccess: tx.currentAccess,
      ids: {
        // authorizeReplay는 저장하지 않는 boundary/line 5개 ID를 먼저 검증합니다.
        next: () => {
          const position = index++
          return position < 5 ? d.ids.next() : (plannedIds[position - 5] ?? d.ids.next())
        },
      },
    })
    const saved = await service.save(
      c,
      {
        scope,
        ledgerId: null,
        expectedRevisionId: null,
        expectedGeneration: 0,
        boundary: {
          ...scopeFields,
          target: boundary.target,
          period,
          reportingCurrency: plan.currency,
          recognitionBasis: boundary.recognitionBasis,
          expectedInputs: [],
        },
        lines: [
          {
            sourceLineKey: `company-usage-plan:${settings.evidenceRevisionId}`,
            categoryId: 'model_api',
            legacyComponent: 'compute',
            tags: ['SYNTHETIC_USAGE_PLAN', 'PARTIAL_SCOPE'],
            chargeType: 'charge',
            originalAmount: calculatedCost(
              Money.of(
                Decimal.parse(plan.monthlyAmount).times(Decimal.fromInteger(months)),
                plan.currency,
              ),
            ),
            fx: null,
            quantity: null,
            rate: null,
            rateUnitQuantity: null,
            servicePeriod: period,
            cashDate: boundary.recognitionBasis === 'nominal_cash' ? period.start : null,
            recognitionPolicy: 'as_reported',
            recurrence: 'recurring',
            inclusion: 'separate',
            includedInLineKey: null,
            scope: { kind: 'unallocated' },
            ownerRole: 'enterprise-review',
            taxRecoverable: null,
            evidence: [],
            assumptions: [
              `서버 선언 계획: ${plan.policyVersion}`,
              `선언 시각: ${plan.declaredAt}`,
              `채택 시각: ${pin.preparedAt ?? c.now.toISOString()}`,
              `원천: ${settings.evidenceRevisionId}; ${settings.evidenceHash}`,
              `부분 범위: ${plan.partialScope}; 전체 비용 절감이 아닙니다.`,
            ],
          },
        ],
      },
      tx,
    )
    if (index !== 12 || saved.revision.id !== plannedIds[5] || saved.ledgerId !== plannedIds[6])
      throw new PlatformError('INTEGRITY_VIOLATION')
    adjusted = saved.revision
  }
  return { adjustedPlanLedgerRevisionId: adjusted.id, actualCostLedgerRevisionId: actual.id }
}
