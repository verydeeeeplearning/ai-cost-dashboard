import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { DecisionCostScopeBindingReader } from '../ports/decision-cost-scope-bindings'
import {
  DECISION_COST_SCOPE_BINDING_METHOD,
  DECISION_COST_SCOPE_BINDING_TAG,
  type DecisionCostScopeBinding,
} from '../dtos/decision-cost-scope-binding'
import type { SyntheticCompanySettings } from '../dtos/synthetic-company-settings'
import { enterpriseRevisionHash } from '../revision-hash'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
const fail = (): never => {
  throw new PlatformError('INTEGRITY_VIOLATION')
}
export class ReadDecisionCostScopeBinding implements DecisionCostScopeBindingReader {
  constructor(
    private readonly tx: EnterpriseReadPorts,
    private readonly deps: {
      hasher: Hasher
      codec: { parse(v: unknown): DecisionCostScopeBinding }
      settingsCodec: { parse(v: unknown): SyntheticCompanySettings }
    },
  ) {}
  private async native(
    context: { scope: 'organization'; organizationId: string; dataMode: 'demo' | 'customer' },
    id: string,
    method: string,
    at?: string,
  ) {
    const e = await this.tx.evidence.getEvidence(context, id)
    if (
      !e ||
      e.id !== id ||
      e.method !== method ||
      !e.provenance.syntheticDependency ||
      (await enterpriseRevisionHash(e, this.deps.hasher)) !== e.payloadHash
    )
      return fail()
    const source = await this.tx.evidence.getSourceRevision(context, e.sourceRevisionId)
    if (
      !source ||
      source.sourceKind !== 'synthetic_fixture' ||
      source.sourceSchemaVersion !== 'synthetic-company-fixed-execution-configuration/1' ||
      (await enterpriseRevisionHash(source, this.deps.hasher)) !== source.payloadHash
    )
      return fail()
    const capture = await this.tx.evidence.getCapture(context, e.captureRevisionId)
    if (
      !capture ||
      capture.sourceRevisionId !== e.sourceRevisionId ||
      capture.storage.kind !== 'native' ||
      (await enterpriseRevisionHash(capture, this.deps.hasher)) !== capture.payloadHash
    )
      return fail()
    const bytes = await this.tx.evidence.readCaptureBytes(
      context,
      capture.id,
      at ?? capture.createdAt,
    )
    if (!bytes) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if ((await this.deps.hasher.sha256Hex(text)) !== capture.capture.rawBytesHash) return fail()
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return fail()
    }
    return { e, capture, body }
  }
  async inspect(boundary: CostBoundaryRevision, lines: readonly CostLineRevision[], at?: string) {
    const tags = lines.flatMap((line) =>
      line.tags.filter((tag) => tag.startsWith(DECISION_COST_SCOPE_BINDING_TAG)),
    )
    const ids = new Set(tags.map((tag) => tag.slice(DECISION_COST_SCOPE_BINDING_TAG.length)))
    if (
      !lines.length ||
      tags.length !== lines.length ||
      ids.size !== 1 ||
      !/^[0-9a-f-]{36}$/.test([...ids][0]!)
    )
      return fail()
    const context = {
      scope: 'organization' as const,
      organizationId: boundary.organizationId,
      dataMode: boundary.dataMode,
    }
    const stored = await this.native(context, [...ids][0]!, DECISION_COST_SCOPE_BINDING_METHOD, at),
      proof = this.deps.codec.parse(stored.body)
    if (
      proof.organizationId !== boundary.organizationId ||
      proof.dataMode !== boundary.dataMode ||
      boundary.target.type !== 'service' ||
      proof.serviceId !== boundary.target.serviceId ||
      stored.e.sourceRevisionId !== proof.settingsSourceRevisionId ||
      stored.e.population !== proof.serviceId ||
      stored.e.measurementBoundary !==
        canonicalJson({
          boundaryRevisionId: proof.derivedBoundaryRevisionId,
          ledgerRevisionId: proof.derivedLedgerRevisionId,
        }) ||
      proof.derivedBoundaryRevisionId !== boundary.id ||
      proof.derivedBoundaryHash !== boundary.payloadHash ||
      (await enterpriseRevisionHash(boundary, this.deps.hasher)) !== boundary.payloadHash
    )
      return fail()
    const settingsRecord = await this.native(
        context,
        proof.settingsEvidenceRevisionId,
        'synthetic-company-fixed-execution-configuration/1',
        at,
      ),
      settings = this.deps.settingsCodec.parse(settingsRecord.body)
    if (
      settingsRecord.e.payloadHash !== proof.settingsEvidenceHash ||
      settingsRecord.e.sourceRevisionId !== proof.settingsSourceRevisionId ||
      settings.profileHash !== proof.profileHash ||
      (await this.deps.hasher.sha256Hex(canonicalJson(settings.profile))) !== proof.profileHash ||
      settings.profile.serviceId !== proof.serviceId ||
      settings.profile.usagePlan?.partialScope !== proof.partialScope ||
      settings.organizationId !== proof.organizationId ||
      settings.dataMode !== proof.dataMode
    )
      return fail()
    const snapshot = await this.tx.inputSnapshots?.getByLedger(
      boundary,
      proof.originalSnapshotLedgerRevisionId,
    )
    const original = snapshot
      ? await this.tx.costLedgers.getLedgerRevision(boundary, snapshot.ledgerRevisionId)
      : null
    const sourceBoundary = original
      ? await this.tx.costLedgers.getBoundaryRevision(boundary, original.boundaryRevisionId)
      : null
    const ledger = await this.tx.costLedgers.getLedgerRevision(
      boundary,
      proof.derivedLedgerRevisionId,
    )
    if (
      !snapshot ||
      snapshot.payloadHash !== proof.originalSnapshotHash ||
      snapshot.organizationId !== proof.organizationId ||
      snapshot.dataMode !== proof.dataMode ||
      !sourceBoundary ||
      !original ||
      !ledger ||
      ledger.boundaryRevisionId !== boundary.id ||
      ledger.payloadHash !== proof.derivedLedgerHash ||
      (await enterpriseRevisionHash(ledger, this.deps.hasher)) !== ledger.payloadHash ||
      canonicalJson(ledger.lines) !== canonicalJson(lines)
    )
      return fail()
    const {
      id: _id,
      entityId: _entity,
      revisionNo: _n,
      parentRevisionId: _p,
      payloadHash: _hash,
      createdAt: _at,
      createdBy: _by,
      categoryScope: _categories,
      expectedInputs: _expected,
      ...actualBoundary
    } = boundary
    const {
      id: _oid,
      entityId: _oe,
      revisionNo: _on,
      parentRevisionId: _op,
      payloadHash: _oh,
      createdAt: _oa,
      createdBy: _ob,
      categoryScope: _oc,
      expectedInputs: _ox,
      ...originalBoundary
    } = sourceBoundary
    void [
      _id,
      _entity,
      _n,
      _p,
      _hash,
      _at,
      _by,
      _categories,
      _expected,
      _oid,
      _oe,
      _on,
      _op,
      _oh,
      _oa,
      _ob,
      _oc,
      _ox,
    ]
    const expectedCategories = TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: categoryId === 'model_api' ? 'included' : 'excluded',
      reason: categoryId === 'model_api' ? null : '합성 API 사용료 부분 비교에서 제외합니다.',
      ownerRole: 'enterprise-review',
    }))
    if (
      canonicalJson(actualBoundary) !== canonicalJson(originalBoundary) ||
      canonicalJson(boundary.categoryScope) !== canonicalJson(expectedCategories) ||
      canonicalJson(boundary.expectedInputs) !==
        canonicalJson(
          proof.periodComplete
            ? []
            : [{ key: 'PERIOD_NOT_OBSERVED_THROUGH_END', categoryId: 'model_api', required: true }],
        ) ||
      settings.profile.usagePlan.currency !== boundary.reportingCurrency ||
      canonicalJson(settings.profile.commercial.period) !== canonicalJson(boundary.period)
    )
      return fail()
    if (
      proof.includedSourceIds &&
      (proof.includedSourceIds.length !== 1 ||
        proof.includedSourceIds[0] !== settings.profile.feedBinding?.sourceId ||
        !settings.profile.measurementBinding)
    )
      return fail()
    const selected = original.lines.filter(
      (line) =>
        line.categoryId === 'model_api' &&
        (!proof.includedSourceIds ||
          (line.sourceDecisionFact &&
            proof.includedSourceIds.includes(line.sourceDecisionFact.fact.sourceId))),
    )
    if (selected.length !== lines.length) return fail()
    const reverse = new Map(
      lines.map((line) => [
        line.entityId,
        selected.find((source) => source.sourceLineKey === line.sourceLineKey)?.entityId,
      ]),
    )
    const clean = (line: CostLineRevision, derived: boolean) => {
      const {
        id,
        entityId,
        revisionNo,
        parentRevisionId,
        payloadHash,
        createdAt,
        createdBy,
        boundaryRevisionId,
        tags,
        assumptions,
        includedInLineId,
        ...body
      } = line
      void [
        id,
        entityId,
        revisionNo,
        parentRevisionId,
        payloadHash,
        createdAt,
        createdBy,
        boundaryRevisionId,
      ]
      return {
        ...body,
        tags: derived
          ? tags.filter((tag) => !tag.startsWith(DECISION_COST_SCOPE_BINDING_TAG))
          : tags,
        assumptions: derived
          ? assumptions.filter((value) => value !== `부분 범위: ${proof.partialScope}`)
          : assumptions,
        includedInLineId:
          derived && includedInLineId !== null ? reverse.get(includedInLineId) : includedInLineId,
      }
    }
    for (const line of lines) {
      const source = selected.find((value) => value.sourceLineKey === line.sourceLineKey)
      if (!source || canonicalJson(clean(line, true)) !== canonicalJson(clean(source, false)))
        return fail()
    }
    const references = [
      ...(await this.tx.inputSnapshots!.requiredReferences(snapshot)),
      {
        kind: 'organization' as const,
        organizationId: proof.organizationId,
        dataKind: 'organization_reference' as const,
      },
    ]
    return {
      references,
      source: {
        context,
        sourceRevisionId: proof.settingsSourceRevisionId,
        captureRevisionId: stored.capture.id,
      },
      additionalSources: [
        {
          context,
          sourceRevisionId: proof.settingsSourceRevisionId,
          captureRevisionId: settingsRecord.capture.id,
        },
      ],
    }
  }
  async requireFixedAccess(
    c: RequestContext,
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const checked = await this.inspect(boundary, lines, c.now.toISOString())
    const control = await this.tx.evidence.getSourceControl(
      checked.source.context,
      checked.source.sourceRevisionId,
    )
    if (!control || !['available', 'superseded'].includes(control.state))
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    await this.tx.evidence.requireCurrentRights(
      checked.source.context,
      checked.source.sourceRevisionId,
      purpose === 'process'
        ? ['read', 'store', 'process']
        : purpose === 'internal_report'
          ? ['read', 'internal_report']
          : ['read'],
      c.now.toISOString(),
    )
    await this.tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: boundary.organizationId,
      action: purpose === 'process' ? 'enterprise.write' : 'enterprise.read',
      references: checked.references,
    })
    return checked.references
  }
}
