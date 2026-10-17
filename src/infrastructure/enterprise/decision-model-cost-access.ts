import 'server-only'
import { AsyncLocalStorage } from 'node:async_hooks'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { HydrateDecisionSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-sensitivity'
import type { DecisionModelCostAccessReader } from '@/application/tca/ports/decision-model-cost-access'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'

interface SnapshotCache {
  readonly models: Map<string, DecisionAnalysisModel>
  readonly access: Map<string, Promise<void>>
}

/** 완료 cache는 tx 객체 안에만 존재합니다. 원천 E0를 최신 평가로 바꾸거나 금액을 재계산하지 않습니다. */
export class DecisionModelCostAccess implements DecisionModelCostAccessReader {
  private readonly snapshots = new WeakMap<EnterpriseReadPorts, SnapshotCache>()
  private readonly active = new AsyncLocalStorage<readonly string[]>()
  constructor(
    private readonly deps: {
      readonly ports: () => EnterpriseReadPorts
      readonly hydrator: Pick<HydrateDecisionSensitivity, 'requireFixedAccess'>
    },
  ) {}
  async requireAccess(
    ...[context, boundary, lines, purpose]: Parameters<
      DecisionModelCostAccessReader['requireAccess']
    >
  ) {
    if (!['read', 'process', 'internal_report'].includes(purpose))
      throw new PlatformError('MALFORMED_REQUEST')
    const native = lines.filter((line) => line.sourceDecisionModel !== undefined)
    if (!native.length) return
    const tx = this.deps.ports()
    if (!tx.analysisModels) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    let cache = this.snapshots.get(tx)
    if (!cache) {
      cache = { models: new Map(), access: new Map() }
      this.snapshots.set(tx, cache)
    }
    for (const line of native) {
      assertSameEnterpriseScope(boundary, line)
      const source = line.sourceDecisionModel!
      if (line.schemaVersion !== 4 || line.boundaryRevisionId !== boundary.id)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const manifest = source.model.sourceManifestHash
      let fixed = cache.models.get(manifest)
      if (!fixed) {
        fixed = (await tx.analysisModels.getByManifestHash(boundary, manifest)) ?? undefined
        if (!fixed) throw new PlatformError('INTEGRITY_VIOLATION')
        cache.models.set(manifest, fixed)
      }
      assertSameEnterpriseScope(boundary, fixed)
      assertSameEnterpriseScope(boundary, fixed.selection.scope)
      if (
        fixed.id !== source.model.id ||
        fixed.payloadHash !== source.model.hash ||
        fixed.sourceManifestHash !== manifest ||
        fixed.selection.evaluationRunId !== source.sourceEvaluation.id ||
        fixed.evaluationFingerprint !== source.sourceEvaluation.fingerprint ||
        fixed.selection.caseId !== source.case.id ||
        fixed.selection.caseRevisionId !== source.case.revisionId ||
        !fixed.selection.alternatives.some(
          (alternative) => alternative.alternativeRevisionId === source.alternativeRevisionId,
        )
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      await this.authorize(context, fixed, tx, cache, purpose)
    }
  }
  private async authorize(
    context: RequestContext,
    fixed: DecisionAnalysisModel,
    tx: EnterpriseReadPorts,
    cache: SnapshotCache,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const path = this.active.getStore() ?? []
    const node = `${fixed.organizationId}:${fixed.dataMode}:${fixed.sourceManifestHash}`
    if (path.includes(node) || path.length >= 32) throw new PlatformError('INTEGRITY_VIOLATION')
    const key = canonicalJson([context.actor, context.now.toISOString(), purpose, node])
    const previous = cache.access.get(key)
    if (previous) return previous
    const check = this.active.run([...path, node], async () => {
      const verified = await this.deps.hydrator.requireFixedAccess(context, fixed, tx, purpose)
      if (
        !verified ||
        verified.id !== fixed.id ||
        verified.payloadHash !== fixed.payloadHash ||
        verified.sourceManifestHash !== fixed.sourceManifestHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    })
    cache.access.set(key, check)
    try {
      await check
    } catch (error) {
      if (cache.access.get(key) === check) cache.access.delete(key)
      throw error
    }
  }
}
