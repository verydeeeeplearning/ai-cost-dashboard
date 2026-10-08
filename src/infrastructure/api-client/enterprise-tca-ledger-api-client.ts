import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { TcaLedgerEdit, TcaLedgerView } from '@/application/tca/ledger-commands'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId } from './enterprise-path'
import { enterpriseServerPath, type EnterpriseWire } from './enterprise-wire'
export type TcaServerLedger = EnterpriseWire<TcaLedgerView>
export type TcaServerLedgerDraft = EnterpriseWire<
  Pick<TcaLedgerEdit, 'boundary' | 'lines' | 'publicRates'>
>
export class EnterpriseTcaLedgerApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  save(
    scope: EnterpriseScopeDto,
    draft: TcaServerLedgerDraft,
    current: TcaServerLedger | null,
    key: string,
    signal?: AbortSignal,
  ): Promise<TcaServerLedger> {
    const segment = current
      ? `tca-ledgers/${enterpriseId(current.ledgerId)}/revisions`
      : 'tca-ledgers'
    return this.api.request(enterpriseServerPath(scope, segment), {
      method: 'POST',
      body: {
        dataMode: scope.dataMode,
        ...draft,
        ...(current
          ? { expectedRevisionId: current.revision.id, expectedGeneration: current.generation }
          : {}),
      },
      idempotencyKey: key,
      signal,
    })
  }
  read(
    scope: EnterpriseScopeDto,
    ledgerId: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<TcaServerLedger> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (revisionId) query.set('revisionId', enterpriseId(revisionId))
    return this.api.request(
      `${enterpriseServerPath(scope, `tca-ledgers/${enterpriseId(ledgerId)}`)}?${query}`,
      { signal },
    )
  }
}
/** 업무 필드만 다음 편집 요청으로 투영한다. 서버 메타데이터는 요청에서 제외한다. */
export function tcaServerLedgerDraft(view: TcaServerLedger): TcaServerLedgerDraft {
  const {
    id,
    entityId,
    organizationId,
    dataMode,
    revisionNo,
    parentRevisionId,
    schemaVersion,
    payloadHash,
    createdAt,
    createdBy,
    ...boundary
  } = view.boundary
  void [
    id,
    entityId,
    organizationId,
    dataMode,
    revisionNo,
    parentRevisionId,
    schemaVersion,
    payloadHash,
    createdAt,
    createdBy,
  ]
  const keys = new Map(view.revision.lines.map((line) => [line.entityId, line.sourceLineKey]))
  const lines = view.revision.lines.map((line) => {
    const {
      id,
      entityId,
      organizationId,
      dataMode,
      revisionNo,
      parentRevisionId,
      schemaVersion,
      payloadHash,
      createdAt,
      createdBy,
      boundaryRevisionId,
      economicEventId,
      origin,
      provenance,
      evidenceLevel,
      includedInLineId,
      ...fields
    } = line
    void [
      id,
      entityId,
      organizationId,
      dataMode,
      revisionNo,
      parentRevisionId,
      schemaVersion,
      payloadHash,
      createdAt,
      createdBy,
      boundaryRevisionId,
      economicEventId,
      origin,
      provenance,
      evidenceLevel,
    ]
    return {
      ...fields,
      includedInLineKey: includedInLineId === null ? null : (keys.get(includedInLineId) ?? null),
    }
  })
  return { boundary, lines }
}
