import 'server-only'
import type { SyntheticCompanyExecutionDependencies } from '@/application/enterprise/use-cases/sync-synthetic-company-execution'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import { calculateDecisionServiceCosts } from '@/application/enterprise/decision-service-costs'
import { MaterializeDecisionServiceCosts } from '@/application/enterprise/use-cases/materialize-decision-service-costs'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { materializeSyntheticCompanyUsageComparison } from '@/application/enterprise/use-cases/materialize-synthetic-company-usage-comparison'
import type { SyntheticCompanySettingsDependencies } from '@/application/enterprise/use-cases/prepare-synthetic-company-settings'
import { captureSyntheticCompanyMeasurements } from '@/application/enterprise/use-cases/capture-synthetic-company-measurements'

/** 원래 평가의 원장과 정상 원천 projection을 사용합니다. 실제 금액에 가산해 계획을 만들지 않습니다. */
export function createSyntheticCompanyComparisonSources(
  d: ObservationDependencies & Pick<SyntheticCompanySettingsDependencies, 'evidence'>,
): SyntheticCompanyExecutionDependencies['comparisonSources'] {
  return async (c, settings, _execution, _fact, tx) => {
    const pin = settings.settings,
      scope = { organizationId: pin.organizationId, dataMode: pin.dataMode },
      profile = pin.profile
    const evaluation = await tx.evaluations.getWorkflowById(scope, pin.evaluationRunId)
    if (!evaluation || evaluation.document.fingerprint !== pin.evaluationFingerprint)
      throw new PlatformError('NOT_FOUND')
    const original = evaluation.document.result.inputManifest.tcaInputs.filter(
      (v) => v.alternativeRevisionId === pin.alternativeRevisionId,
    )
    let adjustedPlanLedgerRevisionId: string | null = null
    if (original.length === 1) {
      const run = await tx.tcaEvaluations.getById(scope, original[0]!.runId)
      if (!run || run.document.fingerprint !== original[0]!.fingerprint)
        throw new PlatformError('INTEGRITY_VIOLATION')
      adjustedPlanLedgerRevisionId = run.document.inputManifest.ledgerRevisionId
    }
    const caseRevision = await tx.cases.getRevision(scope, evaluation.caseRevisionId)
    if (!caseRevision) throw new PlatformError('NOT_FOUND')
    const period = profile.commercial.period,
      selection = {
        currency: caseRevision.currency,
        recognitionBasis:
          caseRevision.costBasis === 'cash' ? ('nominal_cash' as const) : ('period_cost' as const),
      }
    const sources = await new ReadDecisionServiceInputs(d).execute(
      c,
      {
        scope,
        serviceId: profile.serviceId,
        period,
        periodBasis: selection.recognitionBasis === 'nominal_cash' ? 'cash' : 'service',
      },
      tx,
    )
    const draft = await calculateDecisionServiceCosts(sources, selection, c, d.hasher)
    let actualCostLedgerRevisionId: string | null = null
    if (draft.ledger.lines.length) {
      const actual = await new MaterializeDecisionServiceCosts(d).execute(
        c,
        {
          scope,
          serviceId: profile.serviceId,
          period,
          ...selection,
          expectedInputHash: draft.view.inputHash,
        },
        tx,
      )
      actualCostLedgerRevisionId = actual.ledgerRevisionId
      const partial = await materializeSyntheticCompanyUsageComparison(
        d,
        c,
        settings,
        draft,
        sources,
        tx,
      )
      if (partial) {
        adjustedPlanLedgerRevisionId = partial.adjustedPlanLedgerRevisionId
        actualCostLedgerRevisionId = partial.actualCostLedgerRevisionId
      }
    }
    const measured = await captureSyntheticCompanyMeasurements(d, c, settings, sources, tx)
    if (measured) return { adjustedPlanLedgerRevisionId, actualCostLedgerRevisionId, ...measured }
    // 계획의 cohort 참조만 보존합니다. 실적 행이 없으면 0이나 관측 완료로 처리하지 않습니다.
    const h = await d.hasher.sha256Hex(
        canonicalJson({
          purpose: 'synthetic-company-planned-cohort/1',
          organizationId: pin.organizationId,
          dataMode: pin.dataMode,
          serviceId: profile.serviceId,
          period,
          populationId: profile.coverage.populationId,
          definition: profile.commercial.definitionRevisionId,
          cohort: profile.coverage.cohortId,
        }),
      ),
      datasetId = `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
    let planned = await tx.measurements.currentDataset(scope, datasetId)
    if (!planned) {
      const observation = new Observations(d),
        preview = await observation.previewMeasurement(
          c,
          {
            scope,
            sourceText: '[]',
            sourceLocation: 'document:synthetic-company-planned-cohort:1',
            fields: {
              serviceId: profile.serviceId,
              definitionRevisionId: profile.commercial.definitionRevisionId,
              measurementKind: 'labor',
              sourceRevisionId: settings.sourceRevisionId,
              mappingRevisionId: datasetId,
              parserVersion: 'enterprise-measurement-json/1',
              period,
              populationId: profile.coverage.populationId,
              unit: 'person_minute',
              cohort: {
                cohortId: profile.coverage.cohortId,
                basis: 'cohort_complete',
                closed: false,
                observedUntil: period.start,
                expectedPopulationCount: null,
              },
              datumBasis: 'assumed',
              provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
              completeness: {
                kind: 'partial',
                missingScope: 'PLANNED_LABOR_ROWS_NOT_DECLARED',
                excludedRecordKeys: [],
              },
            },
          },
          tx,
        )
      const checked = await observation.validateMeasurement(
        c,
        {
          scope,
          importId: preview.import.id,
          expectedGeneration: preview.import.generation,
          mappingRevisionId: datasetId,
        },
        tx,
      )
      if (!checked.validationHash) throw new PlatformError('VALIDATION_BLOCKED')
      const confirmed = await observation.confirmMeasurement(
        c,
        {
          scope,
          importId: checked.importId,
          datasetId,
          expectedImportGeneration: checked.generation,
          validationHash: checked.validationHash,
          expectedRevisionId: null,
          expectedGeneration: 0,
        },
        tx,
      )
      planned = confirmed.revision
    }
    return {
      adjustedPlanLedgerRevisionId,
      actualCostLedgerRevisionId,
      adjustedOutcomeDatasetRevisionId: null,
      actualOutcomeDatasetRevisionId: null,
      adjustedLaborDatasetRevisionId: planned.id,
      actualLaborDatasetRevisionId: null,
    }
  }
}
