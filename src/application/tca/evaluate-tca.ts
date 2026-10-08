import { projectionManifestForLines, type TcaFixedProjection } from './fixed-projections'
import { TCA_ENGINE_ARTIFACT_HASH } from './engine-artifact'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { normalizeScenarioBase } from '@/application/scenario/normalize-scenario-input'
import { scenarioSchemaVersionOf } from '@/application/dtos/scenario-input'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import {
  calculatedCost,
  notApplicableCost,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  assertOutcomeDefinitionRevision,
  type OutcomeDefinitionRevision,
} from '@/domain/enterprise/outcome-definition'
import {
  TCA_ENGINE_VERSION,
  TCA_POLICY_VERSION,
  type ScenarioInput7,
  type TcaInputManifest,
  type ResultDocument3,
  type TcaEvidenceBindingManifest,
} from './documents'
import type { TcaFixedEvidence } from './fixed-evidence'

export function normalizeTcaScenario(input: ScenarioInput7) {
  const { tca, ...base } = input
  const normalized = normalizeScenarioBase({
    ...base,
    schemaVersion: scenarioSchemaVersionOf(base),
  })
  // 정규 해시에는 기존 normalizer의 null 상태를 그대로 보존한다. 저장 입력은 원래 DTO로 유지한다.
  return { ...normalized, schemaVersion: 7 as const, tca }
}
export function tcaCostDto(cost: CostValue): EnterpriseCostValueDto {
  const amount = (value: Money) => ({ amount: value.amount.toString(), currency: value.currency })
  if (cost.status === 'calculated') return { status: 'calculated', value: amount(cost.value) }
  if (cost.status === 'not_applicable')
    return { status: 'not_applicable', reasonCode: cost.reasonCode }
  return {
    status: 'unknown',
    reasonCode: cost.reasonCode,
    missingFields: [...cost.missingFields],
    ...(cost.knownPartial === undefined ? {} : { knownPartial: amount(cost.knownPartial) }),
  }
}
async function requireHash(
  revision: { readonly payloadHash: string },
  hasher: Hasher,
): Promise<void> {
  const wire = JSON.parse(JSON.stringify(revision)) as Record<string, unknown>
  delete wire.payloadHash
  if ((await hasher.sha256Hex(canonicalJson(wire))) !== revision.payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
}

/** 같은 고정 원장만 계산한다. 현재 접근 확인과 원자 저장은 호출자의 UoW에 있다. */
export async function evaluateTca(
  input: {
    readonly input: ScenarioInput7
    readonly boundary: CostBoundaryRevision
    readonly ledger: CostLedgerRevision
    readonly definition?: OutcomeDefinitionRevision | null
    readonly evidenceBindings?: readonly TcaFixedEvidence[]
    readonly projectionBindings?: readonly TcaFixedProjection[]
  },
  hasher: Hasher,
): Promise<ResultDocument3> {
  const { input: scenario, boundary, ledger } = input
  const plan = scenario.tca
  if (scenario.schemaVersion !== 7 || plan.policyVersion !== TCA_POLICY_VERSION)
    throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  assertSameEnterpriseScope(plan, boundary)
  assertSameEnterpriseScope(plan, ledger)
  if (
    boundary.id !== plan.boundaryRevisionId ||
    boundary.payloadHash !== plan.boundaryHash ||
    ledger.id !== plan.ledgerRevisionId ||
    ledger.payloadHash !== plan.ledgerHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  await requireHash(boundary, hasher)
  await requireHash(ledger, hasher)
  for (const line of ledger.lines) await requireHash(line, hasher)
  for (const fixed of input.projectionBindings ?? []) await requireHash(fixed.projection, hasher)
  const projections = projectionManifestForLines(ledger.lines, input.projectionBindings ?? [])
  const fixedBindings = input.evidenceBindings ?? []
  const evidenceBindings: TcaEvidenceBindingManifest[] = []
  const used = new Set<TcaFixedEvidence>()
  for (const line of ledger.lines)
    for (const ref of line.evidence) {
      const matches = fixedBindings.filter(
        (fixed) =>
          fixed.lineRevisionId === line.id && canonicalJson(fixed.ref) === canonicalJson(ref),
      )
      if (matches.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
      const fixed = matches[0]!
      if (used.has(fixed)) throw new PlatformError('INTEGRITY_VIOLATION')
      used.add(fixed)
      const { source, capture, evidence, rights, applicability } = fixed.binding
      const processingRights = fixed.processingRights ?? rights
      if (
        evidence.id !== ref.revisionId ||
        applicability.id !== ref.applicabilityRevisionId ||
        evidence.sourceRevisionId !== source.id ||
        capture.sourceRevisionId !== source.id ||
        evidence.captureRevisionId !== capture.id ||
        evidence.rightsRevisionId !== rights.id ||
        capture.rightsRevisionId !== rights.id ||
        applicability.evidenceRevisionId !== evidence.id ||
        processingRights.sourceRevisionId !== source.id ||
        processingRights.sourceKind !== source.sourceKind ||
        source.sourceKind !== ref.dataType ||
        evidence.context.scope !== ref.scope ||
        applicability.target.type !== 'business_service' ||
        boundary.target.type !== 'service' ||
        applicability.target.entityId !== boundary.target.serviceId ||
        applicability.target.revisionId !== boundary.target.serviceRevisionId ||
        applicability.status === 'not_applicable'
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      for (const node of [source, capture, evidence, rights, processingRights, applicability])
        await requireHash(node, hasher)
      const node = (revision: { readonly id: string; readonly payloadHash: string }) => ({
        id: revision.id,
        hash: revision.payloadHash,
      })
      evidenceBindings.push({
        lineRevisionId: line.id,
        ref,
        source: { ...node(source), schemaVersion: source.sourceSchemaVersion },
        capture: {
          ...node(capture),
          mode: capture.capture.mode,
          rawBytesHash: capture.capture.rawBytesHash,
          capturedAt: capture.capture.capturedAt,
        },
        evidence: { ...node(evidence), referenceRevisionId: evidence.referenceRevisionId },
        captureRights: node(rights),
        processingRights: node(processingRights),
        applicability: node(applicability),
      })
    }
  if (used.size !== fixedBindings.length) throw new PlatformError('INTEGRITY_VIOLATION')
  const evaluated = evaluateCostLedger(boundary, ledger)
  const outcome = plan.outcome
  const definition = input.definition ?? null
  if (plan.outcomeDefinitionRevisionId !== null) {
    if (definition === null || definition.id !== plan.outcomeDefinitionRevisionId)
      throw new PlatformError('NOT_FOUND')
    assertOutcomeDefinitionRevision(definition)
    assertSameEnterpriseScope(plan, definition)
    await requireHash(definition, hasher)
    if (
      boundary.target.type !== 'service' ||
      definition.serviceId !== boundary.target.serviceId ||
      !sameEnterprisePeriod(definition.period, boundary.period)
    )
      throw new PlatformError('VALIDATION_FAILED')
  } else if (definition !== null) throw new PlatformError('VALIDATION_FAILED')
  let unitCost: CostValue = unknownCost('OUTCOME_NOT_MEASURED', ['outcome'])
  if (outcome.status === 'calculated') {
    if (
      definition === null ||
      definition.status !== 'complete' ||
      definition.unit !== outcome.quantity.unit ||
      definition.populationId !== outcome.quantity.populationId ||
      definition.outcomeKind !== outcome.measurementKind ||
      outcome.confidence !== 'assumed' ||
      outcome.definitionRevisionId !== plan.outcomeDefinitionRevisionId ||
      !sameEnterprisePeriod(outcome.quantity.period, boundary.period)
    )
      throw new PlatformError(
        'VALIDATION_FAILED',
        '결과 분모의 기간·고정 정의가 비용 경계와 다릅니다.',
      )
    const quantity = Decimal.parse(outcome.quantity.value)
    if (!outcome.cohortComplete)
      unitCost = unknownCost('OUTCOME_COHORT_OPEN', ['outcome.cohortComplete'])
    else if (quantity.isZero()) unitCost = notApplicableCost('ZERO_VALID_OUTCOMES')
    else if (evaluated.total.status === 'calculated')
      unitCost = calculatedCost(
        Money.of(evaluated.total.value.amount.dividedBy(quantity), evaluated.total.value.currency),
      )
    else unitCost = unknownCost('TOTAL_COST_UNCONFIRMED', ['total'])
  } else if (outcome.status === 'not_applicable') unitCost = notApplicableCost(outcome.reasonCode)
  const inputManifest: TcaInputManifest = {
    engineArtifactHash: TCA_ENGINE_ARTIFACT_HASH,
    scenarioHash: await hasher.sha256Hex(canonicalJson(normalizeTcaScenario(scenario))),
    boundaryRevisionId: boundary.id,
    boundaryHash: boundary.payloadHash,
    ledgerRevisionId: ledger.id,
    ledgerHash: ledger.payloadHash,
    costLineRevisions: ledger.lines.map((line) => ({ id: line.id, hash: line.payloadHash })),
    evidenceBindings,
    ...(projections.length === 0 ? {} : { projectionBindings: projections }),
    outcomeDefinition:
      definition === null ? null : { id: definition.id, hash: definition.payloadHash },
    policyVersion: TCA_POLICY_VERSION,
  }
  const result = {
    ...evaluated,
    total: tcaCostDto(evaluated.total),
    unallocated: tcaCostDto(evaluated.unallocated),
    unitCost: tcaCostDto(unitCost),
    outcome,
    rows: evaluated.rows.map((row) => ({ ...row, cost: tcaCostDto(row.cost) })),
  }
  const inputHash = await hasher.sha256Hex(canonicalJson(inputManifest))
  const resultHash = await hasher.sha256Hex(canonicalJson(result))
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({
      engineVersion: TCA_ENGINE_VERSION,
      engineArtifactHash: TCA_ENGINE_ARTIFACT_HASH,
      policyVersion: TCA_POLICY_VERSION,
      inputHash,
      resultHash,
    }),
  )
  return {
    format: 'ai-cost-dashboard/result',
    version: 3,
    engineVersion: TCA_ENGINE_VERSION,
    engineArtifactHash: TCA_ENGINE_ARTIFACT_HASH,
    policyVersion: TCA_POLICY_VERSION,
    scenario,
    inputManifest,
    inputHash,
    resultHash,
    fingerprint,
    result,
  }
}
