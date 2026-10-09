import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseDataReference } from './access'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import type { BillingMappingRevision } from '@/domain/enterprise/billing-scope-mapping'
import {
  BILLING_VARIANCE_ORDER,
  type BillingCounterfactual,
  type BillingScopePlan,
} from '@/domain/enterprise/billing-scope-comparison'
import {
  billingCounterfactualTransitionMatches,
  type BillingCounterfactualSelection,
  type BillingCounterfactualBinding,
  type BillingCounterfactualRunPin,
  type BillingCounterfactualLineState,
} from '@/domain/enterprise/billing-counterfactual'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { TcaEvaluationRecord } from '@/application/tca/ports/tca-evaluation-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { tcaCostDto } from '@/application/tca/evaluate-tca'
import {
  requireTcaEvidenceAccess,
  enterpriseDataKindForSource,
} from '@/application/tca/evidence-access'
import { readTcaEvidenceBindings } from '@/application/tca/fixed-evidence'
import { readAccessibleTcaSupportBindings } from '@/application/tca/support-charge-access'
import { readAccessibleSharedResourceBindings } from '@/application/tca/shared-resource-allocation-source'
import type { Hasher } from '@/application/ports/hasher'

type Basis = Pick<
  BillingMappingRevision,
  | 'organizationId'
  | 'dataMode'
  | 'entityId'
  | 'serviceId'
  | 'service'
  | 'ledger'
  | 'boundary'
  | 'definition'
  | 'costLines'
  | 'period'
  | 'currency'
  | 'recognitionBasis'
  | 'components'
>
type Options = {
  readonly purpose?: 'read' | 'process'
  readonly context?: RequestContext
  readonly now?: string
  readonly hasher?: Hasher
}
const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)
const ref = (v: { id: string; payloadHash: string }) => ({ id: v.id, payloadHash: v.payloadHash })
function fail(): never {
  throw new PlatformError(
    'COMPARISON_SCOPE_MISMATCH',
    '고정 반사실의 엔진·범위·단계 입력이 일치하지 않습니다.',
  )
}

function plain(value: unknown): unknown {
  if (value instanceof Money) return { amount: value.amount.toString(), currency: value.currency }
  if (value instanceof Decimal) return value.toString()
  if (Array.isArray(value)) return value.map(plain)
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]))
  return value
}
function state(line: CostLineRevision): BillingCounterfactualLineState {
  const content: Record<string, unknown> = {
    ...line,
    originalAmount: tcaCostDto(line.originalAmount),
  }
  for (const key of [
    'id',
    'payloadHash',
    'createdAt',
    'createdBy',
    'revisionNo',
    'parentRevisionId',
    'evidence',
  ])
    delete content[key]
  content.originalCurrency =
    line.originalAmount.status === 'calculated' ? line.originalAmount.value.currency : null
  content.rateCurrency = line.rate?.currency ?? line.unitCharge?.input.rate?.price?.currency ?? null
  const quantity =
    line.quantity ??
    (line.unitCharge?.input.quantity?.unit
      ? {
          value: line.unitCharge.input.quantity.value,
          unit: canonicalJson(line.unitCharge.input.quantity.unit),
        }
      : null)
  if (line.unitCharge) {
    const unit = line.unitCharge
    delete content.unitCharge
    content.unitChargeFormat = [unit.format, unit.version]
    content.quantity = quantity
    content.rate = unit.input.rate?.price ?? null
    content.rateUnitQuantity = unit.input.rate?.per ?? null
    content.unitChargeCurrency = unit.input.currency
    content.unitConversion = unit.input.unitConversion
    content.fx = unit.input.fxConversion
    content.unitConversionFacts = unit.conversionFacts.filter(
      (fact) => fact.document.kind === 'unit',
    )
    content.fxFacts = unit.conversionFacts.filter((fact) => fact.document.kind === 'fx')
    content.fxFromCurrency = unit.input.fxConversion?.fromCurrency ?? null
    content.fxToCurrency = unit.input.fxConversion?.toCurrency ?? null
  } else {
    content.fxFromCurrency = line.fx?.fromCurrency ?? null
    content.fxToCurrency = line.fx?.toCurrency ?? null
  }
  return {
    key: line.entityId,
    category: line.categoryId,
    chargeType: line.chargeType,
    fields: Object.fromEntries(
      Object.entries(content)
        .filter(([, v]) => v !== undefined)
        .map(([key, v]) => [key, canonicalJson(plain(v))]),
    ),
    quantity,
    hasRate: line.rate !== null || line.unitCharge?.input.rate?.price != null,
  }
}
async function requireReplayAccess(
  tx: EnterpriseReadPorts,
  record: TcaEvaluationRecord,
  ledger: CostLedgerRevision,
  boundary: CostBoundaryRevision,
  options: Options,
) {
  const references: EnterpriseDataReference[] = []
  if (!options.purpose) return references
  const accessLines = ledger.lines.map((line) =>
    line.unitCharge
      ? {
          ...line,
          evidence: [
            ...line.evidence,
            ...line.unitCharge.conversionFacts
              .map((fact) => fact.evidence)
              .filter((ref) => !line.evidence.some((existing) => same(existing, ref))),
          ],
        }
      : line,
  )
  const bindings = options.context
    ? await requireTcaEvidenceAccess(tx, options.context, boundary, accessLines, options.purpose)
    : await readTcaEvidenceBindings(tx.evidence, boundary, accessLines)
  if (!options.context)
    for (const fixed of bindings)
      await tx.evidence.requireCurrentRights(
        fixed.binding.source.context,
        fixed.binding.source.id,
        options.purpose === 'read' ? ['read'] : ['read', 'process', 'internal_report'],
        options.now ?? new Date().toISOString(),
      )
  for (const fixed of bindings)
    if (fixed.binding.source.context.scope === 'organization')
      references.push({
        kind: 'organization',
        organizationId: record.organizationId,
        dataKind: enterpriseDataKindForSource(fixed.binding.source.sourceKind),
      })
  for (const line of ledger.lines)
    if (line.origin === 'organization_record')
      references.push({
        kind: 'organization',
        organizationId: record.organizationId,
        dataKind: enterpriseDataKindForSource(line.provenance.sourceKind),
      })
  if (options.context) {
    const actor = await tx.currentAccess.requireReadAccess({
      actor: options.context.actor,
      organizationId: record.organizationId,
      action: 'calculation.read',
      references,
    })
    await readAccessibleTcaSupportBindings(
      tx,
      options.context,
      ledger.lines,
      options.purpose,
      options.hasher,
    )
    if (ledger.lines.some((line) => line.scope.kind === 'shared_pool')) {
      if (!options.hasher) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const bindings = await readAccessibleSharedResourceBindings(
        tx,
        options.context,
        boundary,
        ledger.lines,
        options.hasher,
      )
      references.push(...bindings.flatMap((binding) => binding.references))
    }
    for (const pin of record.document.inputManifest.projectionBindings ?? []) {
      const projection = await tx.legacyPlanProjections?.getById(record, pin.projection.id)
      if (!projection || projection.payloadHash !== pin.projection.hash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const required = await tx.legacyPlanProjections!.requiredAccessReferences(projection)
      await tx.currentAccess.requireReadAccess({
        actor: options.context.actor,
        organizationId: record.organizationId,
        action: 'calculation.read',
        references: required,
      })
      references.push(...required)
      if (options.purpose === 'process')
        await tx.legacyPlanProjections!.requireCurrentProcessing(projection, actor.userId)
    }
  }
  return references
}
export async function authorizeBillingCounterfactualRuns(
  tx: EnterpriseReadPorts,
  scope: EnterpriseScope,
  selection: BillingCounterfactualSelection,
  context: RequestContext,
  hasher?: Hasher,
) {
  for (const id of new Set([
    selection.reproducedRunId,
    ...selection.steps.flatMap((step) => (step.runId ? [step.runId] : [])),
  ])) {
    const record = await tx.tcaEvaluations.getById(scope, id)
    if (!record) throw new PlatformError('NOT_FOUND')
    const ledger = await tx.costLedgers.getLedgerRevision(
        scope,
        record.document.inputManifest.ledgerRevisionId,
      ),
      boundary = await tx.costLedgers.getBoundaryRevision(
        scope,
        record.document.inputManifest.boundaryRevisionId,
      )
    if (!ledger || !boundary) throw new PlatformError('INTEGRITY_VIOLATION')
    await requireReplayAccess(tx, record, ledger, boundary, {
      context,
      purpose: 'process',
      now: context.now.toISOString(),
      hasher,
    })
  }
}

/** 기존 strict TC reader가 같은 발행 엔진을 실제 재실행한 결과만 연결한다. 외부 호출과 원장 쓰기가 없다. */
async function resolve(
  tx: EnterpriseReadPorts,
  basis: Basis,
  selection: BillingCounterfactualSelection,
  options: Options,
) {
  if (
    selection.steps.length !== BILLING_VARIANCE_ORDER.length ||
    selection.steps.some((step, index) => step.factor !== BILLING_VARIANCE_ORDER[index])
  )
    throw new PlatformError('VALIDATION_FAILED')
  const memo = new Map<string, Awaited<ReturnType<typeof load>>>()
  async function load(runId: string) {
    const record = await tx.tcaEvaluations.getById(basis, runId)
    if (!record) throw new PlatformError('NOT_FOUND')
    const document = record.document,
      input = document.scenario.tca,
      ledger = await tx.costLedgers.getLedgerRevision(basis, input.ledgerRevisionId),
      boundary = await tx.costLedgers.getBoundaryRevision(basis, input.boundaryRevisionId)
    if (
      !ledger ||
      !boundary ||
      record.organizationId !== basis.organizationId ||
      record.dataMode !== basis.dataMode ||
      boundary.target.type !== 'service' ||
      boundary.target.serviceId !== basis.serviceId ||
      boundary.target.serviceRevisionId !== basis.service.id ||
      boundary.id !== basis.boundary.id ||
      boundary.payloadHash !== basis.boundary.payloadHash ||
      !same(boundary.period, basis.period) ||
      boundary.reportingCurrency !== basis.currency ||
      boundary.recognitionBasis !== basis.recognitionBasis ||
      (input.outcomeDefinitionRevisionId !== null &&
        input.outcomeDefinitionRevisionId !== basis.definition.id)
    )
      fail()
    const references = await requireReplayAccess(tx, record, ledger, boundary, options)
    return { record, document, ledger, references }
  }
  const get = async (id: string) => {
    let loaded = memo.get(id)
    if (!loaded) {
      loaded = await load(id)
      memo.set(id, loaded)
    }
    return loaded
  }
  const baseline = await get(selection.reproducedRunId)
  const artifact =
    baseline.document.engineArtifactHash ?? baseline.document.inputManifest.engineArtifactHash
  if (!artifact) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  if (
    baseline.ledger.id !== basis.ledger.id ||
    baseline.ledger.payloadHash !== basis.ledger.payloadHash
  )
    fail()
  const baseScenario = {
    ...baseline.document.scenario,
    tca: { ...baseline.document.scenario.tca, ledgerRevisionId: null, ledgerHash: null },
  }
  const selected = (loaded: Awaited<ReturnType<typeof load>>, ids: readonly string[]) => {
    const lines = ids.map((id) => loaded.ledger.lines.find((line) => line.id === id))
    if (!ids.length || new Set(ids).size !== ids.length || lines.some((line) => !line)) fail()
    if (lines.some((line) => !basis.components.some((component) => component === line!.chargeType)))
      fail()
    return lines as CostLineRevision[]
  }
  const pin = (
    loaded: Awaited<ReturnType<typeof load>>,
    lines: readonly CostLineRevision[],
  ): BillingCounterfactualRunPin => ({
    runId: loaded.record.id,
    inputHash: loaded.document.inputHash,
    resultHash: loaded.document.resultHash,
    fingerprint: loaded.document.fingerprint,
    boundary: {
      id: loaded.document.inputManifest.boundaryRevisionId,
      payloadHash: loaded.document.inputManifest.boundaryHash,
    },
    ledger: ref(loaded.ledger),
    costLines: lines.map(ref),
  })
  const result = (
    loaded: Awaited<ReturnType<typeof load>>,
    lines: readonly CostLineRevision[],
  ): BillingScopePlan => {
    let amount = Decimal.ZERO,
      complete = true
    for (const line of lines) {
      const row = loaded.document.result.rows.find((row) => row.lineRevisionId === line.id)
      if (!row) throw new PlatformError('INTEGRITY_VIOLATION')
      if (!row.includedInTotal || row.cost.status !== 'calculated') {
        complete = false
        continue
      }
      if (row.cost.value.currency !== basis.currency) fail()
      amount = amount.plus(Decimal.parse(row.cost.value.amount))
    }
    return {
      organizationId: basis.organizationId,
      dataMode: basis.dataMode,
      serviceId: basis.serviceId,
      period: basis.period,
      currency: basis.currency,
      recognitionBasis: basis.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost',
      scopeKey: `billing:${basis.entityId}`,
      boundaryRevisionId: basis.boundary.id,
      definitionRevisionId: basis.definition.id,
      components: basis.components,
      amount: complete ? amount.toString() : null,
      complete,
    }
  }
  const baseLines = selected(
    baseline,
    basis.costLines.map((line) => line.id),
  )
  if (!same(baseLines.map(ref), basis.costLines)) fail()
  const binding: BillingCounterfactualBinding = {
    format: 'billing-counterfactual/1',
    engineVersion: baseline.document.engineVersion,
    engineArtifactHash: artifact,
    policyVersion: baseline.document.policyVersion,
    syntheticDependency: true,
    reproduced: pin(baseline, baseLines),
    steps: [],
  }
  const pins: BillingCounterfactualBinding['steps'][number][] = [],
    steps: BillingCounterfactual['steps'][number][] = []
  let previous = baseLines,
    previousLedger = baseline.ledger.lines,
    missing = false
  for (const step of selection.steps) {
    if (step.runId === null) {
      missing = true
      pins.push({ factor: step.factor, run: null, reasonCode: 'COUNTERFACTUAL_INPUT_UNAVAILABLE' })
      steps.push({ factor: step.factor, result: null })
      continue
    }
    if (missing) fail()
    const loaded = await get(step.runId)
    if (
      loaded.document.engineVersion !== binding.engineVersion ||
      loaded.document.policyVersion !== binding.policyVersion ||
      (loaded.document.engineArtifactHash ?? loaded.document.inputManifest.engineArtifactHash) !==
        artifact ||
      !same(
        {
          ...loaded.document.scenario,
          tca: { ...loaded.document.scenario.tca, ledgerRevisionId: null, ledgerHash: null },
        },
        baseScenario,
      )
    )
      fail()
    const lines = selected(
      loaded,
      step.selectedCostLineRevisionIds ??
        previous.map(
          (line) => loaded.ledger.lines.find((next) => next.entityId === line.entityId)?.id ?? '',
        ),
    )
    if (
      !billingCounterfactualTransitionMatches(step.factor, previous.map(state), lines.map(state)) ||
      !billingCounterfactualTransitionMatches(
        step.factor,
        previousLedger.map(state),
        loaded.ledger.lines.map(state),
      )
    )
      fail()
    pins.push({ factor: step.factor, run: pin(loaded, lines), reasonCode: null })
    steps.push({ factor: step.factor, result: result(loaded, lines) })
    previous = lines
    previousLedger = loaded.ledger.lines
  }
  return {
    binding: { ...binding, steps: pins },
    counterfactual: { reproduced: result(baseline, baseLines), steps },
    references: [...memo.values()].flatMap((loaded) => loaded.references),
  }
}
export async function pinBillingCounterfactual(
  tx: EnterpriseReadPorts,
  basis: Basis,
  input: BillingCounterfactualSelection,
  context: RequestContext,
  hasher?: Hasher,
) {
  return (
    await resolve(tx, basis, input, {
      context,
      purpose: 'process',
      now: context.now.toISOString(),
      hasher,
    })
  ).binding
}
export async function readBillingCounterfactual(
  tx: EnterpriseReadPorts,
  basis: BillingMappingRevision,
  options: Options = {},
) {
  const fixed = basis.counterfactual
  if (!fixed) return null
  const value = await resolve(
    tx,
    basis,
    {
      reproducedRunId: fixed.reproduced.runId,
      steps: fixed.steps.map((step) => ({
        factor: step.factor,
        runId: step.run?.runId ?? null,
        ...(step.run
          ? { selectedCostLineRevisionIds: step.run.costLines.map((line) => line.id) }
          : {}),
      })),
    },
    options,
  )
  if (!same(value.binding, fixed)) throw new PlatformError('INTEGRITY_VIOLATION')
  return value
}
