import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import {
  supportChargeSourceId,
  type SupportChargeCalculation,
  type SupportChargePolicyRevision,
} from '@/domain/tca/support-charge-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { SupportChargeRepository } from './ports/support-charge-repository'
import type { CostLedgerRepository } from './ports/cost-ledger-repository'
import type { TcaFixedEvidence } from './fixed-evidence'
import type { TcaFixedProjection } from './fixed-projections'
import { projectionManifestForLines } from './fixed-projections'
import { evidenceManifestForLines } from './evidence-manifest'
import type { TcaSupportBindingManifest } from './documents'
import { projectSupportCharge } from './project-support-charge'

export interface TcaFixedSupportCharge {
  readonly calculation: SupportChargeCalculation
  readonly policy: SupportChargePolicyRevision
  readonly boundary: CostBoundaryRevision
  readonly sourceLedger: CostLedgerRevision
  readonly outputLine: CostLineRevision
  readonly evidenceBindings: readonly TcaFixedEvidence[]
  readonly projectionBindings: readonly TcaFixedProjection[]
}
export async function readTcaSupportBindings(
  reader: Pick<SupportChargeRepository, 'getCalculation' | 'getPolicyRevision'>,
  ledgers: Pick<
    CostLedgerRepository,
    'getBoundaryRevision' | 'getLedgerRevision' | 'getCostLineRevision'
  >,
  lines: readonly CostLineRevision[],
  enrich: (
    boundary: CostBoundaryRevision,
    ledger: CostLedgerRevision,
  ) => Promise<
    Pick<TcaFixedSupportCharge, 'evidenceBindings' | 'projectionBindings'>
  > = async () => ({ evidenceBindings: [], projectionBindings: [] }),
): Promise<readonly TcaFixedSupportCharge[]> {
  const values = new Map<string, TcaFixedSupportCharge>()
  const visiting = new Set<string>()
  async function collect(line: CostLineRevision, id: string): Promise<void> {
    if (visiting.has(id)) throw new PlatformError('INTEGRITY_VIOLATION')
    if (values.has(id)) {
      if (values.get(id)!.outputLine.id !== line.id) throw new PlatformError('INTEGRITY_VIOLATION')
      return
    }
    visiting.add(id)
    const calculation = await reader.getCalculation(line, id)
    if (
      !calculation ||
      calculation.outputLine.id !== line.id ||
      calculation.outputLine.hash !== line.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const boundary = await ledgers.getBoundaryRevision(line, calculation.boundary.id)
    const sourceLedger = await ledgers.getLedgerRevision(line, calculation.sourceLedger.id)
    const policy = await reader.getPolicyRevision(line, calculation.policy.id)
    if (!boundary || !sourceLedger || !policy) throw new PlatformError('INTEGRITY_VIOLATION')
    for (const dependency of calculation.dependencyCalculations) {
      const fixed = await reader.getCalculation(line, dependency.id)
      if (!fixed || fixed.payloadHash !== dependency.hash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const output = sourceLedger.lines.find((candidate) => candidate.id === fixed.outputLine.id)
      if (!output) throw new PlatformError('INTEGRITY_VIOLATION')
      await collect(output, fixed.id)
    }
    values.set(id, {
      calculation,
      policy,
      boundary,
      sourceLedger,
      outputLine: line,
      ...(await enrich(boundary, sourceLedger)),
    })
    visiting.delete(id)
  }
  for (const line of lines) {
    const id = supportChargeSourceId(line.tags)
    if (id !== null) await collect(line, id)
  }
  return [...values.values()]
}

export async function supportManifestForLines(
  boundary: CostBoundaryRevision,
  lines: readonly CostLineRevision[],
  fixed: readonly TcaFixedSupportCharge[],
  hasher: Hasher,
): Promise<readonly TcaSupportBindingManifest[]> {
  const byId = new Map(fixed.map((value) => [value.calculation.id, value]))
  if (byId.size !== fixed.length) throw new PlatformError('INTEGRITY_VIOLATION')
  const used = new Set<string>()
  const visiting = new Set<string>()
  async function verify(id: string): Promise<void> {
    if (visiting.has(id)) throw new PlatformError('INTEGRITY_VIOLATION')
    if (used.has(id)) return
    const value = byId.get(id)
    if (!value) throw new PlatformError('INTEGRITY_VIOLATION')
    visiting.add(id)
    const c = value.calculation
    assertSameEnterpriseScope(boundary, c)
    if (
      c.boundary.id !== boundary.id ||
      c.boundary.hash !== boundary.payloadHash ||
      value.policy.id !== c.policy.id ||
      value.policy.payloadHash !== c.policy.hash ||
      value.sourceLedger.id !== c.sourceLedger.id ||
      value.sourceLedger.payloadHash !== c.sourceLedger.hash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const revision of [
      c,
      value.policy,
      value.boundary,
      value.sourceLedger,
      value.outputLine,
      ...value.sourceLedger.lines,
    ])
      if ((await enterpriseRevisionHash(revision, hasher)) !== revision.payloadHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
    const dependencies: SupportChargeCalculation[] = []
    for (const ref of c.dependencyCalculations) {
      await verify(ref.id)
      const dependency = byId.get(ref.id)!.calculation
      if (dependency.payloadHash !== ref.hash) throw new PlatformError('INTEGRITY_VIOLATION')
      dependencies.push(dependency)
    }
    const projected = await projectSupportCharge(
      {
        boundary: value.boundary,
        ledger: value.sourceLedger,
        policy: value.policy,
        baseLineRevisionIds: c.baseLines.map((ref) => ref.id),
        dependencies,
        metadata: {
          calculationId: c.id,
          lineId: value.outputLine.id,
          entityId: value.outputLine.entityId,
          economicEventId: value.outputLine.economicEventId,
          createdBy: c.createdBy,
          createdAt: c.createdAt,
          cashDate: value.outputLine.cashDate,
        },
      },
      hasher,
    )
    if (
      canonicalJson(projected.calculation) !== canonicalJson(c) ||
      canonicalJson(projected.line) !== canonicalJson(value.outputLine)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    visiting.delete(id)
    used.add(id)
  }
  for (const line of lines) {
    const id = supportChargeSourceId(line.tags)
    if (id !== null) {
      await verify(id)
      if (canonicalJson(byId.get(id)!.outputLine) !== canonicalJson(line))
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  if (used.size !== fixed.length) throw new PlatformError('INTEGRITY_VIOLATION')
  const manifests: TcaSupportBindingManifest[] = []
  for (const value of fixed) {
    const c = value.calculation
    manifests.push({
      lineRevisionId: value.outputLine.id,
      calculation: { id: c.id, hash: c.payloadHash },
      formulaVersion: c.formulaVersion,
      policy: c.policy,
      boundary: c.boundary,
      sourceLedger: c.sourceLedger,
      baseLineRevisions: c.baseLines,
      dependencyCalculations: c.dependencyCalculations,
      sourceCostLineRevisions: value.sourceLedger.lines.map((line) => ({
        id: line.id,
        hash: line.payloadHash,
      })),
      sourceEvidenceBindings: await evidenceManifestForLines(
        value.boundary,
        value.sourceLedger.lines,
        value.evidenceBindings,
        hasher,
      ),
      sourceProjectionBindings: projectionManifestForLines(
        value.sourceLedger.lines,
        value.projectionBindings,
      ),
    })
  }
  return manifests
}
