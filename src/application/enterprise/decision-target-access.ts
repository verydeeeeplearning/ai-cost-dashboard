import type { RequestContext } from '@/application/platform/request-context'
import { evidenceTargets, requireEvidenceReferenceAccess } from './evidence-reference-access'
import type { EnterpriseDataKind, EnterpriseDataReference } from './access'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope, EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import { decisionTargetRevision, type DecisionTarget } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'

export const decisionEvidenceDataKind = (kind: string): EnterpriseDataKind =>
  kind === 'organization_invoice'
    ? 'billing'
    : ['telemetry', 'labor_record', 'public_benchmark'].includes(kind)
      ? 'measurement'
      : kind === 'commercial_contract'
        ? 'commercial_contract'
        : kind === 'official_price'
          ? 'price_contract'
          : 'organization_reference'

/** 고정 대상 그래프에 필요한 자료 권한을 모은다. 최신 head나 actor의 캐시 roles를 사용하지 않는다. */
export async function resolveDecisionTargetReferences(
  ports: EnterpriseReadPorts,
  scope: EnterpriseScope,
  targets: readonly DecisionTarget[],
  guard?: { readonly context: RequestContext; readonly purpose: 'read' | 'process' },
): Promise<readonly EnterpriseDataReference[]> {
  const references: EnterpriseDataReference[] = []
  const done = new Set<string>()
  const active = new Set<string>()
  let visited = 0
  const add = (dataKind: EnterpriseDataKind) =>
    references.push({ kind: 'organization', organizationId: scope.organizationId, dataKind })
  const evidence = (ref: EnterpriseEvidenceRef) =>
    references.push(
      ref.scope === 'public'
        ? { kind: 'public' }
        : {
            kind: 'organization',
            organizationId: ref.organizationId,
            dataKind: decisionEvidenceDataKind(ref.dataType),
          },
    )
  const alternatives = async (
    values: readonly AlternativeRevision[],
    depth: number,
    ownerTargets: readonly DecisionTarget[],
  ) => {
    for (const value of values) {
      if (guard)
        await requireEvidenceReferenceAccess(
          ports,
          guard.context,
          scope,
          value.evidence,
          evidenceTargets([
            ...ownerTargets,
            ...value.components.flatMap((component) =>
              component.target ? [component.target] : [],
            ),
          ]),
          guard.purpose,
        )
      value.evidence.forEach(evidence)
      for (const component of value.components) {
        if (component.target) await visit(component.target, depth)
        if (component.execution) {
          if (component.execution.kind !== 'calculation_run')
            throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          const fixed = await ports.fixedReferences.readCalculationRun(scope, component.execution)
          references.push(...fixed.dataReferences)
          if (fixed.classification.status !== 'classified')
            throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
        }
      }
    }
  }
  const visit = async (target: DecisionTarget, depth: number): Promise<void> => {
    if (
      target.organizationId.toLowerCase() !== scope.organizationId.toLowerCase() ||
      target.dataMode !== scope.dataMode
    )
      throw new PlatformError('NOT_FOUND')
    if (target.type === 'service') return
    const fixed = decisionTargetRevision(target)
    const key = `${target.type}:${fixed.entityId}:${fixed.revisionId}`.toLowerCase()
    if (active.has(key)) throw new PlatformError('INTEGRITY_VIOLATION')
    if (done.has(key)) return
    if (depth >= 64 || ++visited > 1000) throw new PlatformError('INTEGRITY_VIOLATION')
    active.add(key)
    if (!ports.decisionTargets) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const source = await ports.decisionTargets.readRevision(scope, target)
    if (!source || source.type !== target.type) throw new PlatformError('NOT_FOUND')
    if (source.type === 'contract') {
      add('commercial_contract')
      if (guard)
        await requireEvidenceReferenceAccess(
          ports,
          guard.context,
          scope,
          source.revision.evidence,
          evidenceTargets([target]),
          guard.purpose,
        )
      source.revision.evidence.forEach(evidence)
    } else if (source.type === 'resource') {
      add('billing')
      for (const line of source.revision.costLines)
        if (line.provenance.sourceKind !== 'synthetic_fixture')
          add(decisionEvidenceDataKind(line.provenance.sourceKind))
    } else if (source.type === 'portfolio') {
      add('billing')
      for (const choice of source.revision.choices) {
        const owner = await ports.cases.getRevision(scope, choice.caseRevisionId)
        if (!owner) throw new PlatformError('INTEGRITY_VIOLATION')
        for (const ref of owner.targets) await visit(ref, depth + 1)
        await alternatives(
          await ports.cases.listAlternativeRevisions(scope, owner.id),
          depth + 1,
          owner.targets,
        )
      }
      for (const id of source.revision.resourcePoolRevisionIds) {
        const pool = await ports.resources.getRevision(scope, id)
        if (!pool) throw new PlatformError('INTEGRITY_VIOLATION')
        await visit(
          { ...scope, type: 'resource', resourceId: pool.entityId, resourceRevisionId: pool.id },
          depth + 1,
        )
      }
      if (source.revision.baselineRevisionId) {
        const baseline = await ports.portfolios.getRevision(
          scope,
          source.revision.baselineRevisionId,
        )
        if (!baseline) throw new PlatformError('INTEGRITY_VIOLATION')
        await visit(
          {
            ...scope,
            type: 'portfolio',
            portfolioId: baseline.entityId,
            portfolioRevisionId: baseline.id,
          },
          depth + 1,
        )
      }
    }
    active.delete(key)
    done.add(key)
  }
  for (const target of targets) await visit(target, 0)
  return references.filter(
    (ref, index) =>
      references.findIndex(
        (other) =>
          other.kind === ref.kind &&
          (ref.kind === 'public' ||
            (other.kind === 'organization' &&
              other.organizationId === ref.organizationId &&
              other.dataKind === ref.dataKind)),
      ) === index,
  )
}
