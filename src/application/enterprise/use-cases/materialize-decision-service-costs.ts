import { readDecisionInputWithReferences } from '../ports/decision-service-input-snapshots'
import { createDecisionServiceInputSnapshot } from '../decision-service-input-snapshot'
import type { DecisionServiceInputSnapshot } from '../ports/decision-service-input-snapshots'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import {
  calculateDecisionServiceCosts,
  decisionCostDraftId,
  type DecisionServiceCostSelection,
} from '../decision-service-costs'
import { ReadDecisionServiceInputs } from './read-decision-service-inputs'

export type MaterializeDecisionServiceCostsInput = Parameters<
  ReadDecisionServiceInputs['execute']
>[1] &
  DecisionServiceCostSelection & { readonly expectedInputHash: string }
export class MaterializeDecisionServiceCosts {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly capabilities: EnterpriseCapabilities
    },
  ) {}
  async authorizeReplay(
    context: RequestContext,
    input: MaterializeDecisionServiceCostsInput,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    if (!/^[a-f0-9]{64}$/.test(input.expectedInputHash))
      throw new PlatformError('VALIDATION_FAILED')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    if (!tx.inputSnapshots) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const ledgerId = await decisionCostDraftId(
      input.expectedInputHash,
      'ledger:entity',
      this.deps.hasher,
    )
    const identity = await tx.costLedgers.getLedger(input.scope, ledgerId)
    if (identity?.currentRevisionId) {
      const revisionId = await decisionCostDraftId(
        input.expectedInputHash,
        'ledger',
        this.deps.hasher,
      )
      const ledger = await tx.costLedgers.getLedgerRevision(input.scope, revisionId)
      const boundary = ledger
        ? await tx.costLedgers.getBoundaryRevision(input.scope, ledger.boundaryRevisionId)
        : null
      if (
        !ledger ||
        !boundary ||
        boundary.target.type !== 'service' ||
        boundary.target.serviceId !== input.serviceId
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      await requireTcaLedgerReadAccess(tx, context, boundary, ledger, this.deps.hasher)
      if (tx.inputSnapshots) {
        const fixed = await readDecisionInputWithReferences(tx.inputSnapshots, input.scope, {
          ledgerRevisionId: ledger.id,
        })
        const snapshot = fixed?.snapshot
        if (snapshot)
          await tx.currentAccess.requireReadAccess({
            actor: context.actor,
            organizationId: input.scope.organizationId,
            action: 'enterprise.read',
            references: fixed!.references,
          })
      }
    }
    return actor
  }
  async execute(
    context: RequestContext,
    input: MaterializeDecisionServiceCostsInput,
    tx: EnterpriseTransactionalPorts,
  ) {
    const actor = await this.authorizeReplay(context, input, tx)
    const sources = await new ReadDecisionServiceInputs(this.deps).execute(
      context,
      {
        scope: input.scope,
        serviceId: input.serviceId,
        period: input.period,
        periodBasis: input.recognitionBasis === 'nominal_cash' ? 'cash' : 'service',
      },
      tx,
    )
    if (!tx.inputSnapshots) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const costs = await calculateDecisionServiceCosts(
      sources,
      {
        currency: input.currency,
        recognitionBasis: input.recognitionBasis,
      },
      context,
      this.deps.hasher,
    )
    const { view, boundary, ledger } = costs
    const capture = async () => {
      const snapshot = await createDecisionServiceInputSnapshot(
        sources,
        costs,
        context,
        this.deps.hasher,
      )
      await tx.inputSnapshots!.insert(snapshot)
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references: await tx.inputSnapshots!.requiredReferences(snapshot),
      })
      return snapshot
    }
    if (view.inputHash !== input.expectedInputHash) throw new PlatformError('STALE_REVISION')
    if (ledger.lines.length === 0) throw new PlatformError('VALIDATION_REQUIRED')
    const response = (
      b: typeof boundary,
      l: typeof ledger,
      snapshot: DecisionServiceInputSnapshot,
    ) => ({
      ...input.scope,
      serviceId: input.serviceId,
      persisted: true as const,
      inputHash: view.inputHash,
      sourceFingerprint: sources.fingerprint,
      inputSnapshot: {
        status: 'stored' as const,
        payloadHash: snapshot.payloadHash,
        capturedAt: snapshot.capturedAt,
      },
      ledgerId: l.entityId,
      ledgerRevisionId: l.id,
      ledgerHash: l.payloadHash,
      boundaryRevisionId: b.id,
      boundaryHash: b.payloadHash,
    })
    const existing = await tx.costLedgers.getLedger(input.scope, ledger.entityId)
    if (existing?.currentRevisionId) {
      const previous = await tx.costLedgers.getLedgerRevision(input.scope, ledger.id)
      const previousBoundary = previous
        ? await tx.costLedgers.getBoundaryRevision(input.scope, previous.boundaryRevisionId)
        : null
      if (!previous || !previousBoundary) throw new PlatformError('INTEGRITY_VIOLATION')
      await requireTcaLedgerReadAccess(tx, context, previousBoundary, previous, this.deps.hasher)
      try {
        const fixed = await readDecisionInputWithReferences(tx.inputSnapshots, input.scope, {
          ledgerRevisionId: previous.id,
        })
        let snapshot = fixed?.snapshot
        if (!snapshot) {
          snapshot = await capture()
          await recordAuditEvent(
            { ...context, actor },
            {
              organizationId: input.scope.organizationId,
              action: 'enterprise.cost_input_snapshot_captured',
              targetId: previous.entityId,
              beforeRevisionId: null,
              afterRevisionId: previous.id,
              details: {
                ledgerRevisionId: previous.id,
                snapshotHash: snapshot.payloadHash,
                dataMode: input.scope.dataMode,
              },
            },
            tx.audit,
          )
        }
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.read',
          references: fixed?.references ?? (await tx.inputSnapshots.requiredReferences(snapshot)),
        })
        return response(previousBoundary, previous, snapshot)
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
    }
    try {
      await tx.costLedgers.insertLedger({
        ...input.scope,
        id: ledger.entityId,
        generation: 0,
        currentRevisionId: null,
        createdAt: context.now.toISOString(),
        updatedAt: context.now.toISOString(),
        createdBy: actor.userId,
      })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      for (const line of ledger.lines) await tx.costLedgers.insertCostLineRevision(line)
      if (
        !(await tx.costLedgers.saveLedgerRevision(input.scope, {
          revision: ledger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      const snapshot = view.version === 2 ? await capture() : null
      await requireTcaLedgerReadAccess(tx, context, boundary, ledger, this.deps.hasher)
      const captured = snapshot ?? (await capture())
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.cost_ledger_revised',
          targetId: ledger.entityId,
          beforeRevisionId: null,
          afterRevisionId: ledger.id,
          details: {
            revisionId: ledger.id,
            generation: 1,
            dataMode: input.scope.dataMode,
            boundaryRevisionId: boundary.id,
            lineCount: ledger.lines.length,
          },
        },
        tx.audit,
      )
      return response(boundary, ledger, captured)
    } catch {
      // 변경 route의 4xx 응답 저장 경로를 타지 않고 전체 원장·감사를 롤백합니다.
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
}
