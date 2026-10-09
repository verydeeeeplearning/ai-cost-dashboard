import type { ExportedFile } from '@/application/ports/result-exporter'
import type { EnterprisePostDownload } from './enterprise-tca-api-client'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { EnterpriseFixedEvidenceView } from '@/application/enterprise/dtos/evidence'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { TcaEvidenceBindingManifest } from '@/application/tca/documents'
import type { TcaLedgerView } from '@/application/tca/ledger-commands'
import type { EnterpriseWire } from './enterprise-wire'
import { enterpriseServerPath } from './enterprise-wire'
import { enterpriseId } from './enterprise-path'
import { EnterpriseTcaApiClient } from './enterprise-tca-api-client'
import {
  EnterpriseSharedResourceApiClient,
  type SharedResourceNativeView,
} from './enterprise-shared-resource-api-client'
import { PlatformApiClient, PlatformApiError } from './platform-api-client'
export interface TcaLineageSnapshot {
  readonly view: TcaEvaluationView
  readonly ledger: EnterpriseWire<TcaLedgerView> | null
  readonly allocation: SharedResourceNativeView['allocation'] | null
}
export interface TcaLineageEvidence {
  readonly snapshot: TcaLineageSnapshot
  readonly binding: TcaEvidenceBindingManifest
  readonly evidence: EnterpriseFixedEvidenceView | null
}
const fixedError = () => new Error('같은 고정 TC의 범위·개정·hash 근거를 확인하지 못했습니다.')
function checkView(
  scope: EnterpriseScopeDto,
  runId: string,
  view: TcaEvaluationView,
  fingerprint?: string,
) {
  if (
    view.organizationId !== scope.organizationId ||
    view.dataMode !== scope.dataMode ||
    view.runId !== runId ||
    (fingerprint && view.fingerprint !== fingerprint)
  )
    throw fixedError()
  if (view.access === 'restricted') {
    if (view.document !== null || view.sourceWarnings.length) throw fixedError()
    return
  }
  const doc = view.document
  if (
    !doc ||
    doc.version !== 3 ||
    doc.fingerprint !== view.fingerprint ||
    doc.scenario.tca.organizationId !== scope.organizationId ||
    doc.scenario.tca.dataMode !== scope.dataMode
  )
    throw fixedError()
  for (const key of [
    'ledgerRevisionId',
    'ledgerHash',
    'boundaryRevisionId',
    'boundaryHash',
  ] as const)
    if (doc.scenario.tca[key] !== doc.inputManifest[key]) throw fixedError()
}
function checkLedger(snapshot: TcaLineageSnapshot) {
  const { view, ledger } = snapshot,
    doc = view.document
  if (
    !doc ||
    !ledger ||
    ledger.organizationId !== view.organizationId ||
    ledger.dataMode !== view.dataMode ||
    ledger.revision.id !== doc.inputManifest.ledgerRevisionId ||
    ledger.revision.payloadHash !== doc.inputManifest.ledgerHash ||
    ledger.boundary.id !== doc.inputManifest.boundaryRevisionId ||
    ledger.boundary.payloadHash !== doc.inputManifest.boundaryHash ||
    ledger.revision.boundaryRevisionId !== ledger.boundary.id
  )
    throw fixedError()
  const pins = doc.inputManifest.costLineRevisions
  if (
    new Set(pins.map((p) => p.id)).size !== pins.length ||
    pins.length !== ledger.revision.lines.length ||
    doc.result.rows.length !== pins.length ||
    new Set(doc.result.rows.map((p) => p.lineRevisionId)).size !== pins.length
  )
    throw fixedError()
  for (const line of ledger.revision.lines) {
    const pin = pins.find((p) => p.id === line.id),
      row = doc.result.rows.find((p) => p.lineRevisionId === line.id)
    if (
      !pin ||
      pin.hash !== line.payloadHash ||
      !row ||
      row.sourceLineKey !== line.sourceLineKey ||
      row.economicEventId !== line.economicEventId ||
      line.organizationId !== view.organizationId ||
      line.dataMode !== view.dataMode ||
      line.boundaryRevisionId !== ledger.boundary.id
    )
      throw fixedError()
  }
}
/** 기존 고정 GET와 현재 read projection을 이어준다. 금액·도메인 산식을 다시 계산하지 않는다. */
export class EnterpriseTcaLineageApiClient {
  private readonly tca: EnterpriseTcaApiClient
  constructor(
    private readonly api: PlatformApiClient,
    download?: EnterprisePostDownload,
  ) {
    this.tca = new EnterpriseTcaApiClient(api, download)
  }
  async read(
    scope: EnterpriseScopeDto,
    runId: string,
    signal?: AbortSignal,
  ): Promise<TcaLineageSnapshot> {
    const view = await this.tca.read(scope, runId, signal)
    checkView(scope, runId, view)
    if (view.access === 'restricted') return { view, ledger: null, allocation: null }
    const pin = view.document!.inputManifest
    if (!/^[a-f0-9]{64}$/.test(pin.ledgerHash)) throw fixedError()
    const ledger = await this.api.request<EnterpriseWire<TcaLedgerView>>(
      `${enterpriseServerPath(scope, 'tca-ledger-revisions')}/${enterpriseId(pin.ledgerRevisionId)}?${new URLSearchParams({ dataMode: scope.dataMode, expectedLedgerHash: pin.ledgerHash })}`,
      { signal },
    )
    const snapshot: TcaLineageSnapshot = { view, ledger, allocation: null }
    checkLedger(snapshot)
    let allocation: TcaLineageSnapshot['allocation'] = null
    if (
      ledger.revision.lines.some((l) =>
        l.tags.some((t) => t.startsWith('shared-resource-allocation/v1:')),
      )
    ) {
      const native = await new EnterpriseSharedResourceApiClient(this.api).read(
        scope,
        ledger.revision.id,
        signal,
      )
      if (
        native.revision.id !== ledger.revision.id ||
        native.revision.payloadHash !== ledger.revision.payloadHash ||
        native.boundary.payloadHash !== ledger.boundary.payloadHash ||
        native.allocation.allocationRevisionId !== ledger.boundary.allocationPolicyRevisionId ||
        native.allocation.organizationId !== scope.organizationId ||
        native.allocation.dataMode !== scope.dataMode
      )
        throw fixedError()
      allocation = native.allocation
    }
    // 각 고정 GET 뒤에 현재 권리를 다시 확인한다. 중간 회수로 받은 비용을 채택하지 않는다.
    const current = await this.tca.read(scope, runId, signal)
    signal?.throwIfAborted()
    checkView(scope, runId, current, view.fingerprint)
    return current.access === 'restricted'
      ? { view: current, ledger: null, allocation: null }
      : { view: current, ledger, allocation }
  }
  async readEvidence(
    scope: EnterpriseScopeDto,
    previous: TcaLineageSnapshot,
    requested: TcaEvidenceBindingManifest,
    signal?: AbortSignal,
  ): Promise<TcaLineageEvidence> {
    const snapshot = await this.read(scope, previous.view.runId, signal)
    checkView(scope, previous.view.runId, snapshot.view, previous.view.fingerprint)
    if (!snapshot.ledger || !snapshot.view.document)
      return { snapshot, binding: requested, evidence: null }
    const binding = snapshot.view.document.inputManifest.evidenceBindings.find(
      (b) =>
        b.lineRevisionId === requested.lineRevisionId &&
        b.evidence.id === requested.evidence.id &&
        b.applicability.id === requested.applicability.id,
    )
    if (
      !binding ||
      JSON.stringify(binding) !== JSON.stringify(requested) ||
      snapshot.ledger.boundary.target.type !== 'service'
    )
      throw fixedError()
    const target = snapshot.ledger.boundary.target,
      ref = binding.ref
    const read = (applicabilityScope: 'public' | 'organization') =>
      this.api.request<EnterpriseFixedEvidenceView>(
        `${enterpriseServerPath(scope, 'evidence')}/${enterpriseId(binding.evidence.id)}?${new URLSearchParams({ dataMode: scope.dataMode, evidenceScope: ref.scope, applicabilityScope, dataType: ref.dataType, applicabilityRevisionId: enterpriseId(ref.applicabilityRevisionId), targetRevisionId: enterpriseId(target.serviceRevisionId) })}`,
        { signal },
      )
    let evidence: EnterpriseFixedEvidenceView
    try {
      evidence = await read(ref.scope)
    } catch (error) {
      if (
        ref.scope !== 'public' ||
        !(error instanceof PlatformApiError) ||
        error.status !== 404 ||
        error.code !== 'NOT_FOUND'
      )
        throw error
      evidence = await read('organization')
    }
    const f = evidence.fixed
    for (const [actual, pin] of [
      [f.source, binding.source],
      [f.capture, binding.capture],
      [f.evidence, binding.evidence],
      [f.rights, binding.captureRights],
      [f.applicability, binding.applicability],
    ] as const)
      if (actual.id !== pin.id || actual.payloadHash !== pin.hash) throw fixedError()
    if (
      f.source.sourceKind !== ref.dataType ||
      f.evidence.context.scope !== ref.scope ||
      f.applicability.evidenceRevisionId !== binding.evidence.id ||
      f.applicability.target.type !== 'business_service' ||
      f.applicability.target.entityId !== target.serviceId ||
      f.applicability.target.revisionId !== target.serviceRevisionId
    )
      throw fixedError()
    if (
      !evidence.current.uses.read.allowed ||
      evidence.current.state === 'access_restricted' ||
      evidence.current.state === 'unavailable'
    )
      throw new PlatformApiError(403, {
        code: 'EVIDENCE_ACCESS_REVOKED',
        message: '현재 근거 읽기 권한을 확인하지 못했습니다.',
      })
    const current = await this.tca.read(scope, snapshot.view.runId, signal)
    signal?.throwIfAborted()
    checkView(scope, snapshot.view.runId, current, snapshot.view.fingerprint)
    return current.access === 'restricted'
      ? { snapshot: { view: current, ledger: null, allocation: null }, binding, evidence: null }
      : { snapshot: { ...snapshot, view: current }, binding, evidence }
  }
  async exportCsv(
    scope: EnterpriseScopeDto,
    previous: TcaLineageSnapshot,
    projection: 'full' | 'restricted',
    signal?: AbortSignal,
  ): Promise<{ readonly snapshot: TcaLineageSnapshot; readonly file: ExportedFile | null }> {
    const current = await this.read(scope, previous.view.runId, signal)
    checkView(scope, previous.view.runId, current.view, previous.view.fingerprint)
    signal?.throwIfAborted()
    if (projection === 'full' && current.view.access === 'restricted')
      return { snapshot: current, file: null }
    const file = await this.tca.exportCsv(
      scope,
      current.view.runId,
      current.view.fingerprint,
      projection,
      signal,
    )
    signal?.throwIfAborted()
    const latest = await this.read(scope, previous.view.runId, signal)
    checkView(scope, previous.view.runId, latest.view, previous.view.fingerprint)
    signal?.throwIfAborted()
    return {
      snapshot: latest,
      file: projection === 'full' && latest.view.access === 'restricted' ? null : file,
    }
  }
}
