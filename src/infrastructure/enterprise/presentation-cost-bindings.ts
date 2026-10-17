import 'server-only'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { PlatformError } from '@/application/platform/platform-errors'
import { readPresentationDataset, parsePresentationSeedReceipt } from './presentation-case-catalog'
import type { seedPresentationCostCases } from './presentation-cost-seed'

const primaryVariants: Readonly<Record<string, string>> = {
  'CS-C01': 'partial',
  'CS-C02': 'period',
  'CS-C03': 'transition',
  'CS-C04': 'reconciled',
  'CS-C05': 'fixed-fx',
  'CS-C06': 'completed',
}
/** 결과 금액을 복제하지 않고 기존 원장·평가의 고정 참조를 연결합니다. */
export function createPresentationCostBindings(
  input: Pick<
    PresentationSeedReceipt,
    'organizationId' | 'dataMode' | 'sessionId' | 'datasetVersion' | 'services'
  >,
  prepared: Awaited<ReturnType<typeof seedPresentationCostCases>>,
) {
  if (input.dataMode !== 'demo') throw new PlatformError('FORBIDDEN')
  const dataset = readPresentationDataset()
  if (input.datasetVersion !== dataset.version) throw new PlatformError('NOT_FOUND')
  const definitions = dataset.cases.filter((row) => row.family === 'C')
  const organizationId = input.organizationId.toLowerCase()
  if (
    prepared.length !== definitions.length ||
    new Set(prepared.map((row) => row.catalogKey)).size !== definitions.length
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const bindings = definitions.map((definition) => {
    const row = prepared.find((value) => value.catalogKey === definition.key)
    const service = input.services.find((value) => value.key === definition.serviceKey)
    if (!row || !service || service.entityId !== row.serviceId)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const primary = row.evaluations.find((value) => value.key === primaryVariants[definition.key])
    if (!primary) throw new PlatformError('INTEGRITY_VIOLATION')
    const costVariants = row.evaluations.map(({ key, ledger, evaluation }) => {
      const manifest = evaluation.document.inputManifest
      const plan = evaluation.document.scenario.tca
      if (
        !plan ||
        plan.organizationId !== organizationId ||
        plan.dataMode !== 'demo' ||
        plan.ledgerRevisionId !== ledger.revision.id ||
        plan.ledgerHash !== ledger.revision.payloadHash ||
        plan.boundaryRevisionId !== ledger.boundary.id ||
        plan.boundaryHash !== ledger.boundary.payloadHash ||
        ledger.organizationId !== organizationId ||
        ledger.dataMode !== 'demo' ||
        ledger.revision.organizationId !== organizationId ||
        ledger.revision.dataMode !== 'demo' ||
        ledger.boundary.organizationId !== organizationId ||
        ledger.boundary.dataMode !== 'demo' ||
        ledger.revision.entityId !== ledger.ledgerId ||
        ledger.revision.boundaryRevisionId !== ledger.boundary.id ||
        ledger.boundary.target.type !== 'service' ||
        ledger.boundary.target.serviceId !== service.entityId ||
        ledger.boundary.target.serviceRevisionId !== service.revisionId ||
        evaluation.organizationId !== organizationId ||
        evaluation.dataMode !== 'demo' ||
        manifest.ledgerRevisionId !== ledger.revision.id ||
        manifest.ledgerHash !== ledger.revision.payloadHash ||
        manifest.boundaryRevisionId !== ledger.boundary.id ||
        manifest.boundaryHash !== ledger.boundary.payloadHash ||
        evaluation.document.result.recognitionBasis !== ledger.boundary.recognitionBasis
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return {
        key,
        ledgerId: ledger.ledgerId,
        ledgerRevisionId: ledger.revision.id,
        ledgerHash: ledger.revision.payloadHash,
        evaluationRunId: evaluation.id,
        fingerprint: evaluation.document.fingerprint,
      }
    })
    return {
      catalogKey: row.catalogKey,
      serviceId: row.serviceId,
      period: primary.ledger.boundary.period,
      target: {
        kind: 'tca_ledger' as const,
        entityId: primary.ledger.ledgerId,
        revisionId: primary.ledger.revision.id,
      },
      costVariants,
    }
  })
  return parsePresentationSeedReceipt({
    format: 'enterprise-presentation-seed/1',
    organizationId,
    dataMode: 'demo',
    sessionId: input.sessionId,
    datasetVersion: input.datasetVersion,
    services: input.services,
    createdAt: dataset.referenceAt,
    state: 'preparing',
    completedSteps: ['services', 'costs'],
    bindings,
  }).bindings
}
