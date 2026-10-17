'use client'
import { PresentationRevenueRows } from '@/presentation/enterprise/presentation-revenue-rows'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useEffect, useState } from 'react'
import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'
import { EnterpriseObservationRecordApiClient } from '@/infrastructure/api-client/enterprise-observation-record-api-client'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import {
  EnterpriseRevenueApiClient,
  type RevenueImportDraft,
  type RevenueImportView,
  type RevenueCommercialPreview,
} from '@/infrastructure/api-client/enterprise-revenue-api-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import styles from '@/presentation/enterprise/enterprise-editor.module.css'
const api = new EnterpriseRevenueApiClient(serverWorkspaceApi)
type Plan = Extract<ObservationViewDto['revision'], { recordKind: 'commercial_plan' }>
export function ServerProductRevenuePanel({
  scope,
  plan,
  initialSourceRevisionId,
  mappingRevisionId,
  initialImportId,
  initialEntityId,
  parentBusy = false,
  onPendingChange,
}: {
  readonly scope: EnterpriseScopeDto
  readonly plan: Plan
  readonly initialSourceRevisionId: string
  readonly mappingRevisionId: string
  readonly initialImportId?: string
  readonly initialEntityId?: string
  readonly parentBusy?: boolean
  readonly onPendingChange?: (pending: boolean) => void
}) {
  const presentation = usePresentationNavigation()
  const [text, setText] = useState('[]'),
    [source, setSource] = useState(initialSourceRevisionId),
    [format, setFormat] = useState<'enterprise-revenue-json/1' | 'enterprise-revenue-csv/1'>(
      'enterprise-revenue-json/1',
    ),
    [completeness, setCompleteness] = useState<'complete' | 'partial'>('complete'),
    [missing, setMissing] = useState(''),
    [basis, setBasis] = useState<'service_period' | 'cash_received'>('service_period'),
    [importView, setImportView] = useState<RevenueImportView | null>(null),
    [dataset, setDataset] = useState<ObservationViewDto | null>(null),
    [preview, setPreview] = useState<RevenueCommercialPreview | null>(null),
    [confirm, setConfirm] = useState(false),
    [dirty, setDirty] = useState(false)
  const command = useServerCommand(() => {
    setImportView(null)
    setDataset(null)
    setPreview(null)
    setConfirm(false)
  })
  const load = async (signal: AbortSignal) => {
    setImportView(null)
    setDataset(null)
    setPreview(null)
    const importId = serverRef('productRevenueImport') ?? initialImportId,
      revisionId = serverRef('productRevenueDataset'),
      entityId = serverRef('productRevenueEntity') ?? initialEntityId
    if (initialEntityId && entityId !== initialEntityId)
      throw new Error('현재 상품과 다른 매출 자료입니다.')
    const d = entityId
      ? presentation
        ? await new EnterpriseObservationRecordApiClient(serverWorkspaceApi).read(
            scope,
            'revenue_dataset',
            entityId,
            undefined,
            signal,
          )
        : revisionId
          ? await api.readDataset(scope, entityId, revisionId, signal)
          : null
      : null
    signal.throwIfAborted()
    const currentImportId =
      d?.revision.recordKind === 'revenue_dataset' ? d.revision.sourceImportId : undefined
    if (importId || currentImportId) {
      let i = await api.readImport(scope, importId ?? currentImportId!, signal)
      signal.throwIfAborted()
      const checkScope = (value: RevenueImportView) => {
        if (
          value.serviceId !== plan.serviceId ||
          value.definitionRevisionId !== plan.definitionRevisionId ||
          value.segmentRevisionId !== plan.segmentRevisionId
        )
          throw new Error('현재 상품과 매출 원천의 범위가 다릅니다.')
      }
      checkScope(i)
      // 미확정 편집은 보존하되, 과거 확정 참조를 현재 개정의 거래 행으로 표시하지 않습니다.
      if (
        presentation &&
        currentImportId &&
        i.id !== currentImportId &&
        !['preview', 'validated'].includes(i.state)
      ) {
        i = await api.readImport(scope, currentImportId, signal)
        signal.throwIfAborted()
      }
      signal.throwIfAborted()
      checkScope(i)
      setImportView(i)
      setText(JSON.stringify(i.records, null, 2))
      setSource(i.sourceRevisionId)
      setFormat('enterprise-revenue-json/1')
      setCompleteness(i.completeness)
      setMissing(i.missingScope ?? '')
    }
    setDataset(d)
    setDirty(false)
  }
  useServerInitialLoad(load, command.run)
  usePresentationEditGuard(
    dirty || importView?.state === 'preview' || importView?.state === 'validated',
    command.busy,
  )
  const pending =
    dirty || command.busy || importView?.state === 'preview' || importView?.state === 'validated'
  useEffect(() => {
    onPendingChange?.(!!presentation && pending)
    return () => onPendingChange?.(false)
  }, [onPendingChange, pending, presentation])
  const controlsBusy = command.busy || parentBusy
  const draft = (): RevenueImportDraft => ({
    fields: {
      serviceId: plan.serviceId,
      definitionRevisionId: plan.definitionRevisionId,
      segmentRevisionId: plan.segmentRevisionId,
      sourceRevisionId: source,
      mappingRevisionId,
      period: plan.fields.period,
      parserVersion: format,
      completeness,
      missingScope: completeness === 'partial' ? missing : null,
      datumBasis: 'assumed',
      syntheticDependency: true,
    },
    sourceText: text,
  })
  const fixed = dataset?.revision.recordKind === 'revenue_dataset' ? dataset.revision : null
  return (
    <ScreenPanel title={presentation ? '상품 매출 기록' : '상품 매출 모의 자료'}>
      <ScreenNotice title={presentation ? '예상과 관측 기록' : '합성 가정 · 실제 고객 매출 아님'}>
        공급자 가격과 예상 매출은 고객 지불의사·실매출이 아닙니다. 수집 미리보기는 서버 import
        초안을 저장하며, 검증·확정·정정은 별도 행동입니다. 가정 자료를 실측으로 승격하지 않습니다.
        재방문하면 저장한 거래 행과 정정 이력을 다시 확인합니다.
      </ScreenNotice>
      {!presentation && (
        <p>
          연결 상품 고정 개정 {plan.id} · 업무 {plan.serviceId} · 고객군 {plan.segmentRevisionId}
        </p>
      )}
      <div className={styles.stack}>
        {!presentation && (
          <label>
            매출 모의 원천 개정 ID
            <input
              value={source}
              disabled={controlsBusy}
              onChange={(e) => {
                setSource(e.target.value)
                setImportView(null)
              }}
            />
          </label>
        )}
        {!presentation && (
          <label>
            매출 자료 형식
            <select
              value={format}
              disabled={controlsBusy}
              onChange={(e) => {
                setFormat(e.target.value as typeof format)
                setImportView(null)
              }}
            >
              <option value="enterprise-revenue-json/1">JSON</option>
              <option value="enterprise-revenue-csv/1">CSV</option>
            </select>
          </label>
        )}
        <label>
          매출 자료 범위
          <select
            value={completeness}
            disabled={controlsBusy}
            onChange={(e) => {
              setCompleteness(e.target.value as typeof completeness)
              setImportView(null)
            }}
          >
            <option value="complete">{presentation ? '지정한 기간 전체' : '합성 범위 전체'}</option>
            <option value="partial">부분 자료</option>
          </select>
        </label>
        {completeness === 'partial' && (
          <label>
            매출 누락 범위
            <input
              value={missing}
              disabled={controlsBusy}
              onChange={(e) => {
                setMissing(e.target.value)
                setImportView(null)
              }}
            />
          </label>
        )}
        {presentation ? (
          <PresentationRevenueRows
            text={text}
            busy={controlsBusy}
            onChange={(value) => {
              setText(value)
              setImportView(null)
              setDirty(true)
            }}
          />
        ) : (
          <label>
            매출 모의 자료 입력
            <textarea
              value={text}
              disabled={controlsBusy}
              onChange={(e) => {
                setText(e.target.value)
                setImportView(null)
              }}
            />
          </label>
        )}
        <label>
          매출 인식 기준
          <select
            value={basis}
            disabled={controlsBusy}
            onChange={(e) => {
              setBasis(e.target.value as typeof basis)
              setPreview(null)
            }}
          >
            <option value="service_period">서비스 기간</option>
            <option value="cash_received">현금 수취</option>
          </select>
        </label>
      </div>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ScreenAction
        unavailable={
          controlsBusy ||
          !source.trim() ||
          !text.trim() ||
          (completeness === 'partial' && !missing.trim())
        }
        unavailableReason={
          controlsBusy
            ? '요청을 처리하고 있습니다.'
            : !source.trim()
              ? '자료 출처를 먼저 확인하세요.'
              : !text.trim()
                ? '자료 본문를 먼저 확인하세요.'
                : '부분 자료의 누락 범위를 입력하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            const input = draft(),
              i = await api.preview(
                scope,
                input,
                command.key('product-revenue-preview', input),
                signal,
              )
            signal.throwIfAborted()
            if (!i) throw new Error('매출 import 재조회가 필요합니다.')
            rememberServerRef('productRevenueImport', i.id)
            setImportView(i)
            setDirty(i.errors.length > 0)
            setPreview(null)
          })
        }
      >
        매출 수집 미리보기 · 서버 초안 저장
      </ScreenAction>
      <ScreenAction
        unavailable={controlsBusy || importView?.state !== 'preview' || !!importView?.errors.length}
        unavailableReason={
          controlsBusy
            ? '요청을 처리하고 있습니다.'
            : importView?.state !== 'preview'
              ? '자료 미리보기를 먼저 준비하세요.'
              : '자료의 입력 오류를 먼저 수정하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!importView) return
            const i = await api.validate(
              scope,
              importView.id,
              importView.generation,
              command.key('product-revenue-validate', {
                id: importView.id,
                generation: importView.generation,
              }),
              signal,
            )
            signal.throwIfAborted()
            if (!i) throw new Error('매출 import 재조회가 필요합니다.')
            setImportView(i)
          })
        }
      >
        매출 초안 검증
      </ScreenAction>
      <ScreenAction
        unavailable={
          controlsBusy || importView?.state !== 'validated' || !importView?.validationHash
        }
        unavailableReason={
          controlsBusy
            ? '요청을 처리하고 있습니다.'
            : importView?.state !== 'validated'
              ? '자료 검증과 검증 참조를 먼저 확인하세요.'
              : '자료 검증과 검증 참조를 먼저 확인하세요.'
        }
        onClick={() => setConfirm(true)}
      >
        검증 매출 자료 확정·정정
      </ScreenAction>
      <ScreenAction
        unavailable={
          controlsBusy || !importView || !['preview', 'validated'].includes(importView.state)
        }
        unavailableReason={
          controlsBusy
            ? '요청을 처리하고 있습니다.'
            : !importView
              ? '취소할 자료의 미리보기 또는 검증 상태를 확인하세요.'
              : '취소할 자료의 미리보기 또는 검증 상태를 확인하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!importView) return
            await api.reject(
              scope,
              importView.id,
              importView.generation,
              command.key('product-revenue-reject', {
                id: importView.id,
                generation: importView.generation,
              }),
              signal,
            )
            const i = await api.readImport(scope, importView.id, signal)
            signal.throwIfAborted()
            setImportView(i)
          })
        }
      >
        매출 import 폐기 · 고정 자료 유지
      </ScreenAction>
      <ScreenAction
        unavailable={controlsBusy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 매출 자료 다시 조회
      </ScreenAction>
      {importView && (
        <div data-testid="product-revenue-import">
          {!presentation && (
            <p>
              매출 import {importView.id} · 상태 {importView.state} · 세대 {importView.generation} ·
              원문 hash {importView.sourceHash} · 가정 · 합성 의존
            </p>
          )}
          <p>
            검증 hash {importView.validationHash ?? '검증 전'} · parser {importView.parserVersion} ·
            범위 {importView.completeness} · 누락 {importView.missingScope ?? '없음'}
          </p>
          <ScreenTable
            label={presentation ? '매출 거래 행' : '매출 모의 자료 행'}
            headings={['거래', '원매출', '할인', '환불', '인식액', '기준']}
          >
            {importView.records.map((row) => (
              <tr key={row.transactionKey}>
                <th scope="row">{row.transactionKey}</th>
                <td>
                  {row.gross} {row.currency}
                </td>
                <td>{row.discount}</td>
                <td>{row.refund}</td>
                <td>{row.recognized}</td>
                <td>
                  {row.recognitionPolicy} · {row.quantity} {row.unit}
                </td>
              </tr>
            ))}
          </ScreenTable>
          {importView.errors.map((error) => (
            <p role="alert" key={error.sourceRecordKey}>
              {error.sourceRecordKey} · {error.code}
            </p>
          ))}
        </div>
      )}
      {fixed && (
        <p data-testid="product-revenue-dataset">
          매출 고정 개정 {fixed.id} · 자료 {fixed.entityId} · 세대 {dataset?.generation} · 기준{' '}
          {fixed.datumBasis === 'assumed' ? '기록된 가정' : '관측'}
          {!presentation && ' · 합성 의존'} · {fixed.completeness} · 누락{' '}
          {fixed.missingScope ?? '없음'}
        </p>
      )}
      <ScreenAction
        unavailable={controlsBusy || !fixed}
        unavailableReason={
          controlsBusy ? '요청을 처리하고 있습니다.' : '고정 매출 자료를 먼저 확인하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!fixed) return
            const p = await api.commercial(scope, plan.id, fixed.id, basis, signal)
            signal.throwIfAborted()
            setPreview(p)
          })
        }
      >
        고정 상품·매출 함께 미리보기
      </ScreenAction>
      {preview && (
        <div data-testid="product-revenue-preview">
          <p>
            상품 고정 개정 {preview.planRevisionId} · 매출 고정 개정 {fixed?.id} · 인식 {basis} ·
            {!presentation && '합성 의존'}
          </p>
          <p>
            매출 가정 집계{' '}
            {preview.revenue.status === 'calculated'
              ? `${preview.revenue.revenue} ${preview.revenue.currency} · ${preview.revenue.basis}`
              : `미산정 · ${preview.revenue.reasonCode}`}
          </p>
          <p>
            예상 매출{' '}
            {preview.result.status === 'calculated'
              ? `${preview.result.expectedRevenue} ${preview.result.currency}`
              : `미산정 · ${preview.result.reasonCode}`}{' '}
            · 실제 관측 매출{' '}
            {preview.result.status === 'calculated' && preview.result.observedRevenue !== null
              ? preview.result.observedRevenue
              : '없음'}
          </p>
        </div>
      )}
      <ScreenDialog title="매출 자료 확정 확인" open={confirm} onCancel={() => setConfirm(false)}>
        <p>
          새 import의 검증 hash와 현재 자료 세대로 확정합니다. 정정은 같은 자료의 새 개정이며 과거
          고정값을 보존합니다.
        </p>
        <ScreenAction
          unavailable={controlsBusy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => setConfirm(false)}
        >
          매출 확정 취소 · 초안 보존
        </ScreenAction>
        <ScreenAction
          unavailable={controlsBusy || !importView?.validationHash}
          unavailableReason={
            controlsBusy ? '요청을 처리하고 있습니다.' : '자료 검증과 검증 참조를 먼저 확인하세요.'
          }
          onClick={() =>
            void command.run(async (signal) => {
              if (!importView?.validationHash) return
              const input = {
                  expectedImportGeneration: importView.generation,
                  validationHash: importView.validationHash,
                  expectedRevisionId: fixed?.id ?? null,
                  expectedGeneration: dataset?.generation ?? 0,
                  ...(fixed ? { datasetId: fixed.entityId } : {}),
                },
                d = await api.confirm(
                  scope,
                  importView.id,
                  input,
                  command.key('product-revenue-confirm', { id: importView.id, ...input }),
                  signal,
                ),
                i = await api.readImport(scope, importView.id, signal)
              signal.throwIfAborted()
              rememberServerRef('productRevenueEntity', d.revision.entityId)
              rememberServerRef('productRevenueDataset', d.revision.id)
              setDataset(d)
              setImportView(i)
              setPreview(null)
              setConfirm(false)
            })
          }
        >
          매출 확정 실행
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
