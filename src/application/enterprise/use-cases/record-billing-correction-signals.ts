import { ManageDecisionWorkSignals } from './manage-decision-work-signals'
import type { BillingConfirmationSignals } from '@/application/platform/ports/billing-confirmation-signals'
import type { BillingCorrectionImpactReader } from '../ports/billing-correction-impact-reader'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { ObservationAuditRecorder } from '../observation-audit'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { billingCorrectionSignalFields } from '@/domain/enterprise/billing-scope-comparison'
import { assertObservationRevision } from '@/domain/enterprise/observation-record'
import { enterpriseRevisionHash } from '../revision-hash'
import { PlatformError } from '@/application/platform/platform-errors'

/** 서버가 확정·재조회한 교체 사건만 받는다. 임의 target/state/amount를 받는 HTTP 명령이 아니다. */
export function recordBillingCorrectionSignals(deps: {
  readonly tx: ObservationTransactionalPorts
  readonly impacts: BillingCorrectionImpactReader
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly audit: ObservationAuditRecorder
}): BillingConfirmationSignals {
  return {
    confirmed: async (c, change) => {
      if (!change.replacedImportIds.length) return
      const organizationId = change.confirmedImport.organizationId
      const actor = await deps.tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId,
        action: 'billing.manage',
        references: [{ kind: 'organization', organizationId, dataKind: 'billing' }],
      })
      const impacts = await deps.impacts.affected(
        organizationId,
        change.confirmedImport.provider,
        change.confirmedImport.externalAccountId,
        change.replacedImportIds,
      )
      for (const { mapping, condition, previousImportId } of impacts) {
        const scope = { organizationId, dataMode: mapping.dataMode },
          fields = billingCorrectionSignalFields(
            condition,
            previousImportId,
            change.confirmedImport.id,
            true,
          )
        if (!fields) continue
        // 조회는 신호를 만들지 않는다. confirm/replay 중복은 같은 자연키로 한 건에 수렴한다.
        if (
          await deps.tx.observations.findSignal(
            scope,
            fields.conditionRevisionId,
            fields.targetRevisionId,
            fields.causeKey,
          )
        )
          continue
        const current = await deps.tx.observations.current(
          scope,
          'review_condition',
          condition.entityId,
        )
        if (!current || current.revision.id !== condition.id)
          throw new PlatformError('REVISION_CONFLICT')
        await deps.tx.observationReferences.require(
          scope,
          fields.serviceId,
          'target_revision',
          fields.targetRevisionId,
          { ...c, actor },
          'read',
        )
        const unsigned = {
          ...fields,
          ...scope,
          id: deps.ids.next(),
          entityId: deps.ids.next(),
          revisionNo: 1,
          parentRevisionId: null,
          schemaVersion: 1,
          payloadHash: '0'.repeat(64),
          createdAt: c.now.toISOString(),
          createdBy: actor.userId,
        }
        const revision = {
          ...unsigned,
          payloadHash: await enterpriseRevisionHash(unsigned, deps.hasher),
        }
        assertObservationRevision(revision)
        if (!(await deps.tx.observations.save(revision, { revisionId: null, generation: 0 })))
          throw new PlatformError('REVISION_CONFLICT')
        if (deps.tx.workSignals) {
          await new ManageDecisionWorkSignals(deps).capture(
            { ...c, actor },
            scope,
            revision.id,
            deps.tx,
            change.confirmedImport.id,
          )
        }
        await deps.audit(
          deps.tx,
          { ...c, actor },
          {
            organizationId,
            action: 'observation.revised',
            targetId: revision.entityId,
            revisionId: revision.id,
            previousRevisionId: null,
            generation: 1,
            recordKind: 'review_signal',
            sourceHash: null,
          },
        )
      }
    },
  }
}
