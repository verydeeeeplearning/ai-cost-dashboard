'use client'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import { useEffect, useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { MeasurementPreviewFields } from '@/application/enterprise/use-cases/observations'
import type {
  MeasurementDatasetViewDto,
  MeasurementImportViewDto,
} from '@/application/enterprise/dtos/observations'
import {
  EnterpriseObservationApiClient,
  type MeasurementDatasetReadView,
} from '@/infrastructure/api-client/enterprise-observation-api-client'
import { ServerMeasurementPanel } from '@/presentation/enterprise/server-measurement-panel'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ScreenAction } from '@/presentation/enterprise/screen-primitives'
import { presentationLabel } from '@/presentation/enterprise/presentation-values'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from '../server/server-workspace-session'
import styles from '@/presentation/enterprise/screens.module.css'

const api = new EnterpriseObservationApiClient(serverWorkspaceApi)
function RecordFields({
  text,
  onChange,
  busy,
}: {
  readonly text: string
  readonly onChange: (text: string) => void
  readonly busy: boolean
}) {
  const [page, setPage] = useState(0)
  const rows = JSON.parse(text) as Record<string, unknown>[]
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / 20) - 1))
  const editable = new Set([
    'populationCount',
    'eligibleCount',
    'missingCount',
    'qualityPassedCount',
    'sloPassedCount',
    'jointPassedCount',
    'minutes',
    'quantity',
    'completedCount',
    'value',
    'qualityPassed',
    'sloPassed',
    'acceptedDraft',
    'status',
  ])
  const update = (index: number, key: string, value: unknown) =>
    onChange(JSON.stringify(rows.map((r, i) => (i === index ? { ...r, [key]: value } : r))))
  return (
    <div>
      <p>
        입력 {rows.length}행 · {currentPage + 1}/{Math.max(1, Math.ceil(rows.length / 20))}페이지
      </p>
      {rows.slice(currentPage * 20, currentPage * 20 + 20).map((row, localIndex) => {
        const index = currentPage * 20 + localIndex
        return (
          <fieldset key={index} disabled={busy}>
            <legend>
              실적 행 {index + 1} · {presentationLabel(String(row.kind))}
            </legend>
            {Object.entries(row)
              .filter(([k]) => editable.has(k))
              .map(([key, value]) => (
                <label key={key} className={styles.form}>
                  {presentationLabel(key)}
                  {key === 'status' ? (
                    <select
                      value={String(value)}
                      onChange={(e) => update(index, key, e.target.value)}
                    >
                      {[
                        'arrived',
                        'processing',
                        'accepted',
                        'rejected',
                        'abandoned',
                        'cancelled',
                        'pending_review',
                      ].map((v) => (
                        <option key={v} value={v}>
                          {presentationLabel(v)}
                        </option>
                      ))}
                    </select>
                  ) : ['qualityPassed', 'sloPassed', 'acceptedDraft'].includes(key) ? (
                    <select
                      value={value === null ? '' : String(value)}
                      onChange={(e) =>
                        update(index, key, e.target.value === '' ? null : e.target.value === 'true')
                      }
                    >
                      <option value="">미확인</option>
                      <option value="true">충족</option>
                      <option value="false">미충족</option>
                    </select>
                  ) : value && typeof value === 'object' ? (
                    'quantity' in value ? (
                      <input
                        value={String(value.quantity)}
                        inputMode="decimal"
                        onChange={(e) => update(index, key, { ...value, quantity: e.target.value })}
                      />
                    ) : (
                      <span>미확인</span>
                    )
                  ) : (
                    <input
                      value={value === null ? '' : String(value)}
                      inputMode="decimal"
                      onChange={(e) =>
                        update(index, key, e.target.value === '' ? null : e.target.value)
                      }
                    />
                  )}
                </label>
              ))}
          </fieldset>
        )
      })}
      <button
        type="button"
        disabled={busy || currentPage === 0}
        onClick={() => setPage(currentPage - 1)}
      >
        이전 입력 행
      </button>
      <button
        type="button"
        disabled={busy || (currentPage + 1) * 20 >= rows.length}
        onClick={() => setPage(currentPage + 1)}
      >
        다음 입력 행
      </button>
      <button
        type="button"
        disabled={busy || !rows.length}
        onClick={() => onChange(JSON.stringify([...rows, rows[0]]))}
      >
        첫 행 중복 검사
      </button>
    </div>
  )
}
export function PresentationMeasurementEditor({
  scope,
  initial,
  onDataset,
  onPendingChange,
}: {
  readonly scope: EnterpriseScope
  readonly initial: MeasurementDatasetViewDto
  readonly onDataset?: (value: MeasurementDatasetViewDto) => void
  readonly onPendingChange?: (pending: boolean) => void
}) {
  const [dataset, setDataset] = useState<MeasurementDatasetReadView | null>(null),
    [source, setSource] = useState<MeasurementImportViewDto | null>(null),
    [imported, setImported] = useState<MeasurementImportViewDto | null>(null),
    [dirty, setDirty] = useState(false),
    [inputVersion, setInputVersion] = useState(0)
  const command = useServerCommand((error) => {
    setImported(null)
    if (
      error &&
      typeof error === 'object' &&
      'status' in error &&
      [403, 404].includes(Number(error.status))
    ) {
      setDataset(null)
      setSource(null)
    }
  })
  const pending =
    dirty || imported?.import.state === 'preview' || imported?.import.state === 'validated'
  usePresentationEditGuard(pending, command.busy)
  useEffect(() => {
    onPendingChange?.(command.busy || !dataset || !source || pending)
  }, [onPendingChange, command.busy, dataset, source, pending])
  const load = async (signal: AbortSignal) => {
    const fixed = await api.readDatasetHead(scope, initial.revision.entityId, signal)
    if (fixed.revision.entityId !== initial.revision.entityId)
      throw new Error('현재 사례와 다른 실적 자료입니다.')
    const original = await api.readImport(scope, fixed.revision.sourceImportId, signal)
    signal.throwIfAborted()
    setDataset(fixed)
    setSource(original)
    setDirty(false)
    const remembered = serverRef('measurementImport')
    if (remembered) {
      const draft = await api.readImport(scope, remembered, signal)
      signal.throwIfAborted()
      if (
        draft.import.serviceId !== fixed.revision.serviceId ||
        draft.import.definitionRevisionId !== fixed.revision.definitionRevisionId ||
        draft.import.cohort.cohortId !== fixed.revision.cohort.cohortId
      )
        throw new Error('현재 사례와 다른 실적 입력입니다.')
      setImported(['preview', 'validated'].includes(draft.import.state) ? draft : original)
    } else setImported(original)
    setInputVersion((v) => v + 1)
  }
  useServerInitialLoad(load, command.run)
  const s = source?.import
  if (!dataset || !s)
    return (
      <>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <p role="status">
          {command.error
            ? '현재 권한과 원천 참조를 확인한 뒤 다시 조회해 주세요.'
            : '현재 실적 원천을 확인하고 있습니다…'}
        </p>
        {command.error && (
          <ScreenAction unavailable={command.busy} onClick={() => void command.run(load)}>
            현재 권한으로 실적 다시 조회
          </ScreenAction>
        )}
      </>
    )
  const fields: MeasurementPreviewFields = {
    serviceId: s.serviceId,
    definitionRevisionId: s.definitionRevisionId,
    measurementKind: s.measurementKind,
    sourceRevisionId: s.sourceRevisionId,
    mappingRevisionId: s.mappingRevisionId,
    parserVersion: s.parserVersion,
    period: s.period,
    populationId: s.populationId,
    unit: s.unit,
    cohort: s.cohort,
    datumBasis: s.datumBasis,
    provenance: s.provenance,
    completeness: s.completeness,
    ...(s.workloadResultMetadata ? { workloadResultMetadata: s.workloadResultMetadata } : {}),
  }
  return (
    <>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ServerMeasurementPanel
        key={`${dataset.revision.id}:${inputVersion}`}
        initialKind={s.measurementKind}
        fixedKind
        initialText={JSON.stringify((imported?.import ?? s).records)}
        initialCohortId={s.cohort.cohortId}
        examples={{
          outcome: JSON.stringify(s.records),
          quality: JSON.stringify(s.records),
          labor: JSON.stringify(s.records),
        }}
        imported={imported}
        dataset={dataset}
        economic={null}
        busy={command.busy}
        renderSourceEditor={(text, change) => (
          <RecordFields text={text} onChange={change} busy={command.busy} />
        )}
        economicUnavailableReason="같은 기간의 원가·가치 근거를 연결한 뒤 경제성을 확인합니다."
        actions={{
          invalidateImport: () => {
            setImported(null)
            setDirty(true)
          },
          preview: (text) =>
            command.run(async (signal) => {
              const input = { fields, sourceText: text, sourceLocation: '업무 실적 입력' }
              const result = await api.previewMeasurement(
                scope,
                input,
                command.key('measurement-preview', input),
                signal,
              )
              signal.throwIfAborted()
              setImported(result)
              setDirty(result.import.errors.length > 0)
              rememberServerRef('measurementImport', result.import.id)
            }),
          validate: () =>
            command.run(async (signal) => {
              if (!imported) return
              const input = {
                expectedGeneration: imported.import.generation,
                mappingRevisionId: imported.import.mappingRevisionId,
              }
              await api.validateMeasurement(
                scope,
                imported.import.id,
                input,
                command.key('measurement-validate', { id: imported.import.id, ...input }),
                signal,
              )
              const result = await api.readImport(scope, imported.import.id, signal)
              signal.throwIfAborted()
              setImported(result)
            }),
          confirm: () =>
            command.run(async (signal) => {
              if (!imported?.import.validationHash) return
              const input = {
                expectedImportGeneration: imported.import.generation,
                validationHash: imported.import.validationHash,
                datasetId: dataset.revision.entityId,
                expectedRevisionId: dataset.revision.id,
                expectedGeneration: dataset.generation,
              }
              const result = await api.confirmMeasurement(
                scope,
                imported.import.id,
                input,
                command.key('measurement-confirm', { id: imported.import.id, ...input }),
                signal,
              )
              const fresh = await api.readDataset(scope, result.revision.id, signal)
              const confirmed = await api.readImport(scope, imported.import.id, signal)
              signal.throwIfAborted()
              setDataset(fresh)
              setSource(confirmed)
              setImported(confirmed)
              setDirty(false)
              rememberServerRef('measurementDatasetRevision', fresh.revision.id)
              onDataset?.(fresh)
            }),
          reject: () =>
            command.run(async (signal) => {
              if (!imported) return
              await api.rejectMeasurement(
                scope,
                imported.import.id,
                imported.import.generation,
                command.key('measurement-reject', {
                  id: imported.import.id,
                  generation: imported.import.generation,
                }),
                signal,
              )
              setImported(await api.readImport(scope, imported.import.id, signal))
            }),
          read: () => command.run(load),
          economic: async () => {
            throw new Error('같은 기간의 원가·가치 근거가 필요합니다.')
          },
        }}
      />
      <p data-testid="presentation-measurement-outcome">
        고정 실적의 공동 통과 결과:{' '}
        {dataset.outcome.status === 'calculated'
          ? `${dataset.outcome.value}건`
          : `미확인 · ${dataset.outcome.reasonCode}`}
      </p>
    </>
  )
}
