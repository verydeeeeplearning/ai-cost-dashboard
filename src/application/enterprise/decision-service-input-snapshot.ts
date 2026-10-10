import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionServiceInputSnapshot } from './ports/decision-service-input-snapshots'
import type { ReadDecisionServiceInputs } from './use-cases/read-decision-service-inputs'
import type { calculateDecisionServiceCosts } from './decision-service-costs'

export async function createDecisionServiceInputSnapshot(
  sources: Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>,
  costs: Awaited<ReturnType<typeof calculateDecisionServiceCosts>>,
  context: RequestContext,
  hasher: Hasher,
): Promise<DecisionServiceInputSnapshot> {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  const key = (v: { sourceId: string; sourceRecordKey: string; sourceRevision: string }) =>
    canonicalJson([v.sourceId, v.sourceRecordKey, v.sourceRevision])
  const dependencies = new Set(sources.dependencies.map((v) => key(v.fact)))
  const missing = new Map(
    sources.entries.flatMap((v) =>
      (v.fact?.provenanceRefs ?? [])
        .filter((pin) => !dependencies.has(key(pin)))
        .map((pin) => [key(pin), pin] as const),
    ),
  )
  const value = {
    format: 'ai-cost-dashboard/decision-service-input-snapshot' as const,
    version: costs.view.version,
    organizationId: sources.organizationId,
    dataMode: sources.dataMode,
    ledgerRevisionId: costs.ledger.id,
    boundaryRevisionId: costs.boundary.id,
    inputManifest: sources.inputManifest,
    sourceManifestHash: sources.inputManifestHash,
    sourceResultHash: sources.resultHash,
    sourceFingerprint: sources.fingerprint,
    costSelection: { currency: costs.view.currency, recognitionBasis: costs.view.recognitionBasis },
    costPolicyVersion: costs.view.inputManifest.policyVersion,
    costEngineArtifactHash: costs.view.inputManifest.engineArtifactHash,
    inputHash: costs.view.inputHash,
    lineageIssues: sources.entries.map((v) => v.lineage.issues),
    missingDependencies: [...missing.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, value]) => value),
    costExclusions: costs.view.exclusions,
    syntheticDependency: sources.syntheticDependency,
    capturedAt: context.now.toISOString(),
    createdBy: context.actor.userId,
  }
  return { ...value, payloadHash: await hasher.sha256Hex(canonicalJson(value)) }
}
