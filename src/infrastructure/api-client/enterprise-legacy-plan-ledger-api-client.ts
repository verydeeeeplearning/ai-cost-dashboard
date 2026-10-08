import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  LegacyPlanLedgerCommands,
  LegacyPlanLedgerSelection,
} from '@/application/tca/legacy-plan-ledger-commands'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId } from './enterprise-path'
import { enterpriseServerPath, type EnterpriseWire } from './enterprise-wire'
export type LegacyPlanLedgerDraft = Omit<LegacyPlanLedgerSelection, 'scope'>
export type LegacyPlanLedgerPreview = EnterpriseWire<
  Awaited<ReturnType<LegacyPlanLedgerCommands['preview']>>
>
export type SavedLegacyPlanLedger = EnterpriseWire<
  Awaited<ReturnType<LegacyPlanLedgerCommands['save']>>
>
export type LegacyPlanLedgerProof = EnterpriseWire<
  Awaited<ReturnType<LegacyPlanLedgerCommands['read']>>
>
export class EnterpriseLegacyPlanLedgerApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  preview(
    scope: EnterpriseScopeDto,
    draft: LegacyPlanLedgerDraft,
    signal?: AbortSignal,
  ): Promise<LegacyPlanLedgerPreview> {
    return this.api.request(enterpriseServerPath(scope, 'legacy-plan-ledgers/preview'), {
      method: 'POST',
      body: { dataMode: scope.dataMode, ...draft },
      signal,
    })
  }
  save(
    scope: EnterpriseScopeDto,
    draft: LegacyPlanLedgerDraft,
    previewFingerprint: string,
    key: string,
    signal?: AbortSignal,
  ): Promise<SavedLegacyPlanLedger> {
    return this.api.request(enterpriseServerPath(scope, 'legacy-plan-ledgers'), {
      method: 'POST',
      body: { dataMode: scope.dataMode, ...draft, previewFingerprint },
      idempotencyKey: key,
      signal,
    })
  }
  read(
    scope: EnterpriseScopeDto,
    projectionId: string,
    signal?: AbortSignal,
  ): Promise<LegacyPlanLedgerProof> {
    return this.api.request(
      `${enterpriseServerPath(scope, `legacy-plan-projections/${enterpriseId(projectionId)}`)}?${new URLSearchParams({ dataMode: scope.dataMode })}`,
      { signal },
    )
  }
}
