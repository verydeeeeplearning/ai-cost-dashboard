'use client'
import type {
  PresentationHubDetail,
  PresentationHubBootstrap,
} from '@/application/enterprise/dtos/presentation-hub'
import type { OperatingServerView } from '@/infrastructure/api-client/enterprise-operations-api-client'
import { operatingModelDraft } from '@/infrastructure/api-client/enterprise-operations-api-client'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import { PresentationNavigationProvider } from '@/presentation/enterprise/presentation-navigation-context'
import { OperationsPanel } from '../server/server-operations-panel'
import { PresentationInvestmentEditor } from './investment-editor'
import { PresentationProductEditor } from './product-editor'
import type { InvestmentAllocation } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { PresentationInvestmentLoader } from './investment-loader'
import { PresentationCostEditor } from './cost-editor'
import type { ScenarioInput7 } from '@/application/tca/documents'
import type { TcaServerLedger } from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import type { MeasurementDatasetViewDto } from '@/application/enterprise/dtos/observations'
import { PresentationMeasurementEditor } from './measurement-editor'
import { PresentationFollowupEditor } from './followup-editor'
import type { FollowupComparison } from '@/infrastructure/api-client/enterprise-followup-comparison-api-client'
import { PresentationApiEditor } from './api-editor'
import { PresentationDecisionEditor } from './decision-editor'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import type { DecisionExecutionView } from '@/application/enterprise/dtos/decision-execution-plan'
import type { PortfolioServerEvaluation } from '@/application/enterprise/dtos/ui-editing'
import { PresentationExecutionEditor } from './execution-editor'
import { PresentationBillingEditor } from './billing-editor'
import type { BillingMappingView } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'

const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
function editableRecords(detail: PresentationHubDetail) {
  return detail.sections.filter((s) => s.status === 200 && object(s.value).revision)
}
export function presentationEditorHref(detail: PresentationHubDetail) {
  if (
    ![
      'CS-A01',
      'CS-A03',
      'CS-A04',
      'CS-A05',
      'CS-J01',
      'CS-J03',
      'CS-J04',
      'CS-J05',
      'CS-J06',
    ].includes(detail.item.key) &&
    !['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].includes(detail.item.family)
  )
    return null
  const url = new URL(detail.item.href, 'http://localhost')
  url.searchParams.set('edit', '1')
  for (const section of editableRecords(detail)) {
    const value = object(section.value),
      identity = object(value.identity),
      revision = object(value.revision)
    const name =
      section.key === 'baseline'
        ? 'modelBaseline'
        : revision.kind === 'operating_model'
          ? 'model'
          : revision.kind === 'demand_policy'
            ? 'demand'
            : revision.kind === 'redeployment_plan'
              ? 'redeployment'
              : null
    if (name)
      url.searchParams.set(name, String(name === 'modelBaseline' ? revision.id : identity.id))
    if (revision.recordKind === 'commercial_plan')
      url.searchParams.set('commercialPlan', String(revision.entityId))
  }
  if (detail.item.family === 'B' && !url.searchParams.has('modelBaseline')) {
    const current = editableRecords(detail).find(
      (s) => object(object(s.value).revision).kind === 'operating_model',
    )
    if (current)
      url.searchParams.set('modelBaseline', String(object(object(current.value).revision).id))
  }
  return url.pathname + url.search
}
export function PresentationCaseEditor({
  detail,
  bootstrap,
  home,
}: {
  readonly detail: PresentationHubDetail
  readonly bootstrap: PresentationHubBootstrap
  readonly home: string
}) {
  const scope = { organizationId: bootstrap.organizationId, dataMode: 'demo' as const }
  const pins = new URL(detail.item.href, 'http://localhost').searchParams
  const serviceId = detail.editing?.serviceId ?? pins.get('serviceId'),
    serviceRevisionId = detail.editing?.serviceRevisionId ?? pins.get('serviceRevisionId')
  if (!serviceId || !serviceRevisionId)
    return <p role="alert">업무 입력의 고정 참조를 다시 조회해 주세요.</p>
  const records = editableRecords(detail)
  const portfolio = detail.sections.find((s) => s.status === 200 && s.key === 'portfolio')
    ?.value as PortfolioServerEvaluation | undefined
  const portfolioId = detail.editing?.requests
    .find((r) => r.key === 'portfolio')
    ?.path.match(/\/portfolios\/([^/]+)\/evaluations\//)?.[1]
  const projectId = object(
    (
      object(detail.sections.find((s) => s.key === 'budget')?.value).links as unknown[] | undefined
    )?.[0],
  ).projectId
  const execution = detail.sections.find((s) => s.status === 200 && s.key === 'execution')
    ?.value as DecisionExecutionView | undefined
  const measurement = records.find((s) => 'measurementKind' in object(object(s.value).revision))
    ?.value as MeasurementDatasetViewDto | undefined
  const cost = detail.sections.find(
    (s) => s.status === 200 && s.view === 'tca' && object(s.value).ledger,
  )
  const costValue = object(cost?.value)
  const followup = detail.sections
    .filter(
      (s) =>
        s.status === 200 &&
        object(object(s.value).document).policyVersion === 'decision-followup-comparison/1',
    )
    .at(-1)
  const product = records.find(
    (s) => object(object(s.value).revision).recordKind === 'commercial_plan',
  )?.value as ObservationViewDto | undefined
  const revenue = records
    .filter((s) => object(object(s.value).revision).recordKind === 'revenue_dataset')
    .at(-1)?.value as ObservationViewDto | undefined
  const operating = records.find(
    (s) => object(object(s.value).revision).kind === 'operating_model' && s.key !== 'baseline',
  )?.value as OperatingServerView | undefined
  const investment = records.find((s) => {
    const revision = object(object(s.value).revision)
    return (
      ('costLines' in revision && 'capacity' in revision) ||
      'paymentEvents' in revision ||
      'choices' in revision
    )
  })?.value as InvestmentServerView | undefined
  const contracts = records
    .filter((s) => 'paymentEvents' in object(object(s.value).revision))
    .map((s) => s.value as InvestmentServerView)
  const allocation = records
    .filter(
      (s) => 'sourceCostLineId' in object(object(s.value).revision) && 'result' in object(s.value),
    )
    .at(-1)?.value as InvestmentAllocation | undefined
  const transitionRequest = detail.editing?.requests.find((r) =>
    r.path.endsWith('/contract-transition-previews'),
  )
  const asOf = object(transitionRequest?.body).asOf
  const references = Object.fromEntries(
    records.flatMap((section) => {
      const v = object(section.value),
        r = object(v.revision),
        identity = object(v.identity)
      const key =
        section.key === 'baseline'
          ? 'modelBaseline'
          : r.kind === 'operating_model'
            ? 'model'
            : r.kind === 'demand_policy'
              ? 'demand'
              : r.kind === 'redeployment_plan'
                ? 'redeployment'
                : null
      return key ? [[key, String(key === 'modelBaseline' ? r.id : identity.id)]] : []
    }),
  )
  if (operating && !references.modelBaseline) references.modelBaseline = operating.revision.id
  return (
    <PresentationNavigationProvider
      value={{ homeHref: home, caseHref: detail.item.href, discloseInputOrigin: false }}
    >
      {detail.item.family === 'A' ? (
        <PresentationApiEditor scope={scope} detail={detail} bootstrap={bootstrap} />
      ) : followup ? (
        <PresentationFollowupEditor
          scope={scope}
          initial={object(followup.value).document as FollowupComparison}
        />
      ) : cost && costValue.ledger && object(costValue.document).scenario ? (
        <PresentationCostEditor
          scope={scope}
          initial={costValue.ledger as TcaServerLedger}
          original={object(costValue.document).scenario as ScenarioInput7}
        />
      ) : operating ? (
        <OperationsPanel
          bootstrap={{
            scenario: { tca: scope },
            operatingService: { service: { id: serviceId }, revision: { id: serviceRevisionId } },
            operatingFields: operatingModelDraft(operating),
            currentReferences: references,
            serviceOptions: detail.editing?.services,
          }}
        />
      ) : investment ? (
        <PresentationInvestmentEditor
          scope={scope}
          initial={investment}
          contracts={contracts}
          transitionAsOf={typeof asOf === 'string' ? asOf : undefined}
          serviceRevisionId={serviceRevisionId}
          initialAllocation={allocation}
        />
      ) : detail.item.key === 'CS-G06' ? (
        <PresentationBillingEditor
          scope={scope}
          bootstrap={bootstrap}
          initial={detail.sections.find((s) => s.key === 'mapping')!.value as BillingMappingView}
        />
      ) : detail.item.key === 'CS-J03' && portfolio && portfolioId ? (
        <PresentationInvestmentLoader
          scope={scope}
          target={{
            kind: 'portfolio',
            entityId: portfolioId,
            revisionId: portfolio.portfolioRevisionId,
          }}
          serviceRevisionId={serviceRevisionId}
          fixedEvaluation={portfolio}
          projectId={typeof projectId === 'string' ? projectId : undefined}
        />
      ) : detail.item.key === 'CS-J04' && execution ? (
        <PresentationExecutionEditor scope={scope} initial={execution} />
      ) : ['CS-J01', 'CS-J05', 'CS-J06'].includes(detail.item.key) ? (
        <PresentationDecisionEditor
          scope={scope}
          initial={detail.sections.find((s) => s.key === 'decision')!.value as DecisionCaseViewDto}
          workspaceHref={detail.workspaceHref}
        />
      ) : product ? (
        <PresentationProductEditor scope={scope} plan={product} revenue={revenue} />
      ) : measurement ? (
        <PresentationMeasurementEditor scope={scope} initial={measurement} />
      ) : detail.editing?.target?.kind === 'portfolio' ? (
        <PresentationInvestmentLoader
          scope={scope}
          target={detail.editing.target}
          serviceRevisionId={serviceRevisionId}
          fixedEvaluation={portfolio}
        />
      ) : (
        <p role="alert">
          현재 이용 권한으로 변경할 입력을 찾지 못했습니다. 사례 상세에서 확인해 주세요.
        </p>
      )}
    </PresentationNavigationProvider>
  )
}
