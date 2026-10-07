import { PlatformError } from '@/application/platform/platform-errors'
import type { Clock } from '@/application/ports/clock'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  assertEnterpriseScope,
  assertEnterpriseEvidenceRef,
  assertEnterpriseUuid,
  type EnterpriseEvidenceRef,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { assertSameEvidenceContext } from '@/domain/enterprise/evidence-source'
import {
  ENTERPRISE_SOURCE_USES,
  decideEnterpriseSourceUse,
  type EnterpriseSourceUseDecision,
  type EnterpriseSourceUse,
} from '@/domain/enterprise/source-rights'
import type { EnterpriseCurrentReadAccessReader } from '../ports/current-access-reader'
import type { EnterpriseEvidenceReadUnitOfWork } from '../ports/evidence-read-unit-of-work'
import type { EnterpriseFixedEvidenceView } from '../dtos/evidence'
import { enterpriseEvidenceDataReference, evidenceOrganizationContext } from '../evidence-access'

export interface EnterpriseFixedEvidenceQuery {
  readonly ref: EnterpriseEvidenceRef
  readonly targetRevisionId: string
  readonly applicabilityScope: 'public' | 'organization'
}
/** 고정 본문은 snapshot에서 읽고 현재 접근·권리는 응답 직전에 새 읽기 범위에서 검사합니다. */
export class ReadEnterpriseEvidenceState {
  constructor(
    private readonly deps: {
      readonly readUow: EnterpriseEvidenceReadUnitOfWork
      readonly currentAccess: EnterpriseCurrentReadAccessReader
      readonly clock: Clock
    },
  ) {}
  async execute(
    actor: Actor,
    scope: EnterpriseScope,
    query: EnterpriseFixedEvidenceQuery,
  ): Promise<EnterpriseFixedEvidenceView> {
    assertEnterpriseScope(scope)
    assertEnterpriseEvidenceRef(query.ref, scope)
    assertEnterpriseUuid(query.ref.revisionId, 'revisionId')
    assertEnterpriseUuid(query.ref.applicabilityRevisionId, 'applicabilityRevisionId')
    assertEnterpriseUuid(query.targetRevisionId, 'targetRevisionId')
    const sourceContext =
      query.ref.scope === 'public'
        ? { scope: 'public' as const }
        : evidenceOrganizationContext(query.ref)
    const references = [enterpriseEvidenceDataReference(sourceContext, query.ref.dataType)]
    const access = {
      actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
      references,
    }
    const fixed = await this.deps.readUow.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(access)
      const context =
        query.applicabilityScope === 'public'
          ? { scope: 'public' as const }
          : evidenceOrganizationContext(scope)
      const value = await tx.evidence.readFixedEvidenceBinding(
        context,
        query.ref.revisionId,
        query.ref.applicabilityRevisionId,
        query.targetRevisionId,
      )
      if (value === null) throw new PlatformError('NOT_FOUND')
      assertSameEvidenceContext(value.evidence.context, sourceContext)
      if (value.evidence.provenance.sourceKind !== query.ref.dataType)
        throw new PlatformError('INTEGRITY_VIOLATION')
      return value
    })
    const now = this.deps.clock.now()
    let current: EnterpriseFixedEvidenceView['current']
    try {
      current = await this.deps.readUow.readSnapshot(async (tx) => {
        const control = await tx.evidence.getSourceControl(fixed.source.context, fixed.source.id)
        if (control === null) throw new PlatformError('INTEGRITY_VIOLATION')
        const rights =
          control.currentRightsRevisionId === null
            ? null
            : await tx.evidence.getRightsRevision(
                fixed.source.context,
                control.currentRightsRevisionId,
              )
        if (control.currentRightsRevisionId !== null && rights === null)
          throw new PlatformError('INTEGRITY_VIOLATION')
        const state =
          control.currentStateRevisionId === null
            ? null
            : await tx.evidence.getSourceState(fixed.source.context, control.currentStateRevisionId)
        if (control.currentStateRevisionId !== null && state === null)
          throw new PlatformError('INTEGRITY_VIOLATION')
        const uses = Object.fromEntries(
          ENTERPRISE_SOURCE_USES.map((use) => [
            use,
            rights === null
              ? { allowed: false, reason: 'unconfirmed' }
              : decideEnterpriseSourceUse(rights, use, now),
          ]),
        ) as Record<EnterpriseSourceUse, EnterpriseSourceUseDecision>
        return {
          state: control.state,
          rightsRevisionId: rights?.id ?? null,
          uses,
          newAdoptionAllowed:
            control.state === 'available' &&
            uses.read.allowed &&
            uses.process.allowed &&
            ['exact', 'compatible', 'approximate'].includes(fixed.applicability.status),
          reproduction:
            control.state === 'access_restricted' || !uses.read.allowed || !uses.store.allowed
              ? 'restricted'
              : fixed.capture.capture.mode === 'stored'
                ? 'stored'
                : 'link_only',
          reasonCode: state?.reasonCode ?? null,
          replacementRevisionId: state?.replacementRevisionId ?? null,
          checkedAt: now,
        }
      })
    } catch (error) {
      if (
        !(error instanceof PlatformError) ||
        !['STORAGE_UNAVAILABLE', 'EVIDENCE_UNAVAILABLE'].includes(error.code)
      )
        throw error
      current = {
        state: 'unavailable',
        rightsRevisionId: null,
        uses: Object.fromEntries(
          ENTERPRISE_SOURCE_USES.map((use) => [use, { allowed: false, reason: 'unconfirmed' }]),
        ) as Record<EnterpriseSourceUse, EnterpriseSourceUseDecision>,
        newAdoptionAllowed: false,
        reproduction: 'unavailable',
        reasonCode: 'SOURCE_STATUS_UNAVAILABLE',
        replacementRevisionId: null,
        checkedAt: now,
      }
    }
    await this.deps.currentAccess.requireReadAccess(access)
    return { fixed, current, syntheticDependency: fixed.evidence.provenance.syntheticDependency }
  }
}
