'use client'
import { useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import { EnterpriseRevenueApiClient } from '@/infrastructure/api-client/enterprise-revenue-api-client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ProductPanel, type ProductBootstrap } from '../server/server-product-panel'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
} from '../server/server-workspace-session'

const api = new EnterpriseRevenueApiClient(serverWorkspaceApi)
export function PresentationProductEditor({
  scope,
  plan,
  revenue,
}: {
  readonly scope: EnterpriseScope
  readonly plan: ObservationViewDto
  readonly revenue?: ObservationViewDto
}) {
  const [source, setSource] = useState<ProductBootstrap['measurement']['fields'] | null>(null)
  const command = useServerCommand(() => setSource(null))
  useServerInitialLoad(async (signal) => {
    if (plan.revision.recordKind !== 'commercial_plan') throw new Error('상품 조건이 필요합니다.')
    const fields: ProductBootstrap['measurement']['fields'] = {
      definitionRevisionId: plan.revision.definitionRevisionId,
      period: plan.revision.fields.period,
    }
    if (revenue?.revision.recordKind === 'revenue_dataset') {
      const imported = await api.readImport(scope, revenue.revision.sourceImportId, signal)
      signal.throwIfAborted()
      if (
        imported.serviceId !== plan.revision.serviceId ||
        imported.definitionRevisionId !== plan.revision.definitionRevisionId ||
        imported.segmentRevisionId !== plan.revision.segmentRevisionId
      )
        throw new Error('현재 상품과 매출 원천의 범위가 다릅니다.')
      setSource({
        ...fields,
        sourceRevisionId: imported.sourceRevisionId,
        mappingRevisionId: imported.mappingRevisionId,
        revenueImportId: imported.id,
        revenueEntityId: revenue.revision.entityId,
      })
    } else setSource(fields)
  }, command.run)
  if (plan.revision.recordKind !== 'commercial_plan') return null
  return (
    <>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      {source ? (
        <ProductPanel
          bootstrap={{
            scenario: { tca: scope },
            serviceId: plan.revision.serviceId,
            planId: plan.revision.entityId,
            planRevisionId: plan.revision.id,
            measurement: { fields: source },
          }}
        />
      ) : (
        <p role="status">상품의 현재 원천을 확인하고 있습니다…</p>
      )}
    </>
  )
}
