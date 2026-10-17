'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import type { MeasurementKind } from '@/domain/enterprise/measurement-dataset'
import type {
  MeasurementDatasetViewDto,
  MeasurementImportViewDto,
  ObservationViewDto,
} from '@/application/enterprise/dtos/observations'
import { EnterpriseObservationApiClient } from '@/infrastructure/api-client/enterprise-observation-api-client'
import { EnterpriseObservationRecordApiClient } from '@/infrastructure/api-client/enterprise-observation-record-api-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import { serverPersistentCommandKey } from './server-persistent-command-key'
const api = new EnterpriseObservationApiClient(serverWorkspaceApi),
  values = new EnterpriseObservationRecordApiClient(serverWorkspaceApi)
export function ServerBillingObservationPanel({
  bootstrap: b,
  onSelect,
}: {
  readonly bootstrap: NonNullable<ServerWorkspaceBootstrap['billingObservation']>
  readonly onSelect: (dataset: MeasurementDatasetViewDto, valueIds: readonly string[]) => void
}) {
  const scope = { organizationId: b.definition.organizationId, dataMode: b.definition.dataMode },
    [kind, setKind] = useState<MeasurementKind>('outcome'),
    [text, setText] = useState(b.examples.outcome),
    [imported, setImported] = useState<MeasurementImportViewDto | null>(null),
    [dataset, setDataset] = useState<MeasurementDatasetViewDto | null>(null),
    [value, setValue] = useState<ObservationViewDto | null>(null),
    [amount, setAmount] = useState(b.valueFields.amount),
    [dialog, setDialog] = useState<'confirm' | 'value' | null>(null)
  const ref = (name: string) => `billing-${b.definition.serviceId}-${kind}-${name}`
  const command = useServerCommand(() => {
    setImported(null)
    setDataset(null)
    setValue(null)
    setDialog(null)
  })
  const load = async (signal: AbortSignal) => {
    const importId = serverRef(ref('import')),
      datasetId = serverRef(ref('dataset')),
      valueEntity = serverRef(`billing-${b.definition.serviceId}-value`)
    if (importId) setImported(await api.readImport(scope, importId, signal))
    if (datasetId) setDataset(await api.readDataset(scope, datasetId, signal))
    if (valueEntity)
      setValue(await values.read(scope, 'value_claim', valueEntity, undefined, signal))
    signal.throwIfAborted()
  }
  useServerInitialLoad(load, command.run)
  const preview = () =>
    command.run(async (signal) => {
      const input = {
        ...b.measurement,
        sourceText: text,
        fields: {
          ...b.measurement.fields,
          measurementKind: kind,
          unit: kind === 'labor' ? ('person_minute' as const) : b.measurement.fields.unit,
          cohort: {
            ...b.measurement.fields.cohort,
            cohortId: `${b.measurement.fields.cohort.cohortId}-${kind}`,
          },
        },
      }
      const key = await serverPersistentCommandKey(
        `billing-measurement:${scope.organizationId}:${kind}`,
        input,
      )
      const saved = await api.previewMeasurement(scope, input, key, signal)
      signal.throwIfAborted()
      setImported(saved)
      rememberServerRef(ref('import'), saved.import.id)
    })
  const confirm = () =>
    command.run(async (signal) => {
      if (!imported?.import.validationHash) throw new Error('실적 검증이 필요합니다.')
      const body = {
        expectedImportGeneration: imported.import.generation,
        validationHash: imported.import.validationHash,
        expectedRevisionId: dataset?.revision.id ?? null,
        expectedGeneration: dataset?.generation ?? 0,
        ...(dataset ? { datasetId: dataset.revision.entityId } : {}),
      }
      const key = await serverPersistentCommandKey(
          `billing-confirm:${scope.organizationId}:${imported.import.id}`,
          body,
        ),
        saved = await api.confirmMeasurement(scope, imported.import.id, body, key, signal)
      signal.throwIfAborted()
      setDataset(saved)
      setImported(await api.readImport(scope, imported.import.id, signal))
      rememberServerRef(ref('dataset'), saved.revision.id)
      setDialog(null)
    })
  const saveValue = () =>
    command.run(async (signal) => {
      const body = {
        ...(value ? { entityId: value.revision.entityId } : {}),
        expectedRevisionId: value?.revision.id ?? null,
        expectedGeneration: value?.generation ?? 0,
        fields: { ...b.valueFields, amount },
      }
      const key = await serverPersistentCommandKey(
          `billing-value:${scope.organizationId}:${b.definition.serviceId}`,
          body,
        ),
        saved = await values.revise(scope, body, key, signal)
      signal.throwIfAborted()
      setValue(saved)
      rememberServerRef(`billing-${b.definition.serviceId}-value`, saved.revision.entityId)
      setDialog(null)
    })
  return (
    <ScreenPanel title="청구 업무의 합성 실적·가치 입력">
      <ScreenNotice title="같은 업무·정의·기간">
        업무 {b.definition.serviceId} · 정의 {b.definition.id}. 기간 운영의 합성 공수·공동
        품질·결과를 따로 고정합니다. 미래 코호트 완료나 실제 절감·재무 확인으로 표시하지 않습니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <label>
        청구 업무 실적 종류
        <select
          aria-label="청구 업무 실적 종류"
          value={kind}
          disabled={command.busy}
          onChange={(e) => {
            const next = e.target.value as MeasurementKind
            setKind(next)
            setText(b.examples[next])
            setImported(null)
            setDataset(null)
            setDialog(null)
          }}
        >
          <option value="outcome">결과</option>
          <option value="labor">공수</option>
          <option value="quality">공동 품질·SLO</option>
        </select>
      </label>
      <label>
        청구 업무 실적 JSON
        <textarea
          aria-label="청구 업무 실적 JSON"
          rows={6}
          value={text}
          disabled={command.busy}
          onChange={(e) => {
            setText(e.target.value)
            setImported(null)
          }}
        />
      </label>
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        청구 업무 실적 현재 조회
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void preview()}
      >
        청구 업무 실적 미리보기 저장
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || imported?.import.state !== 'preview'}
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '자료 미리보기를 먼저 준비하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!imported) throw new Error('실적 미리보기 필요')
            const body = {
                expectedGeneration: imported.import.generation,
                mappingRevisionId: imported.import.mappingRevisionId,
              },
              key = await serverPersistentCommandKey(
                `billing-validate:${scope.organizationId}:${imported.import.id}`,
                body,
              )
            await api.validateMeasurement(scope, imported.import.id, body, key, signal)
            setImported(await api.readImport(scope, imported.import.id, signal))
          })
        }
      >
        청구 업무 실적 검증
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || imported?.import.state !== 'validated'}
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '자료 검증과 검증 참조를 먼저 확인하세요.'
        }
        onClick={() => setDialog('confirm')}
      >
        청구 업무 실적 확정·정정 확인
      </ScreenAction>
      {imported && (
        <p data-testid="billing-native-measurement-import">
          {imported.import.id} · {imported.import.state} · 검증 오류{' '}
          {imported.import.errors.map((e) => e.code).join(' / ') || '없음'}
        </p>
      )}
      {dataset && (
        <p data-testid="billing-native-measurement-dataset">
          {dataset.revision.measurementKind} · dataset {dataset.revision.entityId} · 개정{' '}
          {dataset.revision.id} · generation {dataset.generation} · assumed · 합성{' '}
          {String(dataset.syntheticDependency)}
        </p>
      )}
      <label>
        청구 업무 가치 가정 (USD)
        <input
          aria-label="청구 업무 가치 가정 (USD)"
          value={amount}
          disabled={command.busy}
          inputMode="decimal"
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => setDialog('value')}
      >
        청구 업무 가치 초안 저장 확인
      </ScreenAction>
      {value && (
        <p data-testid="billing-native-value">
          개정 {value.revision.id} ·{' '}
          {value.revision.recordKind === 'value_claim' ? value.revision.state : ''} · 합성 가정 ·
          실현 절감 미확인
        </p>
      )}
      <ScreenAction
        unavailable={command.busy || !dataset || kind === 'labor'}
        unavailableReason={
          command.busy
            ? '요청을 처리하고 있습니다.'
            : !dataset
              ? '고정 관측 dataset를 먼저 확인하세요.'
              : '공수 자료는 해당 공수 고정 경로를 이용하세요.'
        }
        onClick={() => {
          if (dataset)
            onSelect(
              dataset,
              value?.revision.recordKind === 'value_claim' ? [value.revision.id] : [],
            )
        }}
      >
        현재 청구 업무 성과·가치를 비교 초안에 선택
      </ScreenAction>
      <ScreenDialog
        open={dialog !== null}
        title="같은 청구 업무의 새 개정 확인"
        onCancel={() => setDialog(null)}
      >
        <p>
          실적 정정은 같은 dataset의 현재 CAS를 확인합니다. 가치 초안은 지급·재무 승인으로 승격하지
          않습니다.
        </p>
        <ScreenAction onClick={() => setDialog(null)}>청구 업무 입력 취소</ScreenAction>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => void (dialog === 'value' ? saveValue() : confirm())}
        >
          청구 업무 입력 저장
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
