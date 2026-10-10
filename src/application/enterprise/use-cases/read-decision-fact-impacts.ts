import type { EnterpriseDecisions } from './decisions'
import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertDecisionFactIdentity,
  decisionFactChangeFrom,
  type DecisionFactIdentity,
} from '@/domain/enterprise/decision-fact-lineage'
import { decisionFactDataReferences } from '../decision-fact-access'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { DecisionFactImpact } from '../ports/decision-fact-impact-reader'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'

export class ReadDecisionFactImpacts {
  constructor(
    private readonly unitOfWork: EnterpriseUnitOfWork,
    private readonly hasher: Hasher,
    private readonly workflowReader?: Pick<EnterpriseDecisions, 'readWorkflowEvaluation'>,
  ) {}
  async execute(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly sourceId: string
      readonly key: DecisionFactIdentity
    },
  ) {
    const fixed = structuredClone(input),
      request = structuredClone(context)
    assertEnterpriseScope(fixed.scope)
    assertDecisionFactIdentity(fixed.key)
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(fixed.sourceId))
      throw new PlatformError('MALFORMED_REQUEST')
    const access = {
      actor: request.actor,
      organizationId: fixed.scope.organizationId,
      action: 'enterprise.read' as const,
    }
    const verify = async (tx: EnterpriseReadPorts, impacts: readonly DecisionFactImpact[]) => {
      const ledgerIds = new Set(
        impacts.filter((v) => v.ledgerRevisionId !== null).map((v) => v.ledgerRevisionId!),
      )
      const tcaIds = new Set(impacts.filter((v) => v.kind === 'tca').map((v) => v.id))
      for (const id of tcaIds) {
        const run = await tx.tcaEvaluations.getById(fixed.scope, id)
        if (!run) throw new PlatformError('INTEGRITY_VIOLATION')
        ledgerIds.add(run.document.inputManifest.ledgerRevisionId)
      }
      for (const id of ledgerIds) {
        const ledger = await tx.costLedgers.getLedgerRevision(fixed.scope, id)
        if (!ledger) throw new PlatformError('INTEGRITY_VIOLATION')
        const boundary = await tx.costLedgers.getBoundaryRevision(
          fixed.scope,
          ledger.boundaryRevisionId,
        )
        if (!boundary) throw new PlatformError('INTEGRITY_VIOLATION')
        await requireTcaLedgerReadAccess(tx, request, boundary, ledger, this.hasher)
        if (!tx.inputSnapshots) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
        const snapshot = await tx.inputSnapshots.getByLedger(fixed.scope, id)
        if (snapshot)
          await tx.currentAccess.requireReadAccess({
            ...access,
            references: await tx.inputSnapshots.requiredReferences(snapshot),
          })
      }
      for (const row of impacts.filter((v) => v.kind === 'line' && v.ledgerRevisionId === null)) {
        const line = await tx.costLedgers.getCostLineRevision(fixed.scope, row.id)
        const boundary = await tx.costLedgers.getBoundaryRevision(
          fixed.scope,
          row.boundaryRevisionId,
        )
        if (!line || !boundary || !tx.costLedgers.validateDecisionFactInputs)
          throw new PlatformError('INTEGRITY_VIOLATION')
        await tx.currentAccess.requireReadAccess({
          ...access,
          references: await tx.costLedgers.validateDecisionFactInputs(boundary, [line]),
        })
      }
    }
    const result = await this.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(access)
      if (!tx.facts || !tx.factImpacts) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const anchor = await tx.facts.getFact(fixed.scope, fixed.sourceId, fixed.key)
      if (!anchor) throw new PlatformError('NOT_FOUND')
      await tx.currentAccess.requireReadAccess({
        ...access,
        references: decisionFactDataReferences(fixed.scope, [anchor.fact.kind]),
      })
      const lineage = await tx.facts.readLineage(fixed.scope, fixed.sourceId, fixed.key)
      if (!lineage) throw new PlatformError('NOT_FOUND')
      const references = decisionFactDataReferences(
        fixed.scope,
        lineage.revisions.map((v) => v.kind),
      )
      await tx.currentAccess.requireReadAccess({ ...access, references })
      const impacts = await tx.factImpacts.find(
        fixed.scope,
        lineage.revisions.map((v) => ({
          sourceId: v.sourceId,
          sourceRecordKey: v.sourceRecordKey,
          sourceRevision: v.sourceRevision,
          payloadHash: v.payloadHash,
        })),
      )
      await verify(tx, impacts)
      return {
        lineage,
        impacts,
        references,
        changeFromAnchor: decisionFactChangeFrom(anchor.fact, lineage),
      }
    })
    for (const row of new Map(
      result.impacts.filter((v) => v.kind === 'evaluation').map((v) => [v.id, v]),
    ).values()) {
      if (!this.workflowReader || !row.caseId) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      await this.workflowReader.readWorkflowEvaluation(
        request,
        { scope: fixed.scope, caseId: row.caseId, evaluationRunId: row.id },
        { now: () => request.now.toISOString() },
      )
    }
    await this.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({ ...access, references: result.references })
      await verify(tx, result.impacts)
    })
    return {
      context: fixed.scope,
      lineage: result.lineage,
      changeFromAnchor: result.changeFromAnchor,
      impacts: result.impacts,
      coverage: {
        kind: 'stored_input_manifest_and_cost_line_pins' as const,
        includes: [
          'cost_line_pins',
          'inputManifest.lineages.revisions',
          'inputManifest.dependencies',
          'inputManifest.lineages.missingParents',
          'missingDependencies',
        ],
        excludes: [
          'unstored_inputs',
          'public_reference_revisions',
          'legacy_ledgers_without_manifest',
        ],
        complete: false as const,
      },
      persisted: false as const,
    }
  }
}
