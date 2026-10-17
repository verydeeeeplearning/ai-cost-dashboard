'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { DecisionCommercialPlanView } from '@/application/enterprise/dtos/decision-commercial-plan'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { DecisionCommercialApiClient } from '@/infrastructure/api-client/decision-commercial-api-client'
import { DecisionCommercialScreen } from '@/presentation/enterprise/decision-commercial-screen'
import { ScreenAction, ScreenNotice } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import styles from '@/presentation/enterprise/screens.module.css'
import type { EnterpriseDerivedCsvApiClient } from '@/infrastructure/api-client/enterprise-derived-csv-api-client'
import { DecisionCsvDownload } from './decision-csv-download'

interface Props {
  readonly api: PlatformApiClient
  readonly csvApi?: EnterpriseDerivedCsvApiClient
  readonly scope: EnterpriseScopeDto
  readonly planRevisionId: string
  readonly initialRecognitionPolicy?: 'service_period' | 'cash_received'
  readonly onRecognitionPolicy?: (policy: 'service_period' | 'cash_received') => void
  readonly initialRevenueRevisionId?: string
  readonly identityKey: string
  readonly writerEnabled: boolean
  readonly onRevenueRevision?: (revisionId: string) => void
}
export function DecisionCommercialClient(props: Props) {
  return (
    <CommercialTarget
      key={[
        props.identityKey,
        props.scope.organizationId,
        props.scope.dataMode,
        props.planRevisionId,
        props.initialRevenueRevisionId,
        props.initialRecognitionPolicy,
        props.writerEnabled,
      ].join(':')}
      {...props}
    />
  )
}
function CommercialTarget({
  api,
  csvApi,
  scope,
  planRevisionId,
  initialRevenueRevisionId,
  initialRecognitionPolicy = 'service_period',
  onRecognitionPolicy,
  writerEnabled,
  onRevenueRevision,
}: Props) {
  const client = useMemo(() => new DecisionCommercialApiClient(api), [api])
  const [view, setView] = useState<DecisionCommercialPlanView | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true),
    [attempt, setAttempt] = useState(0)
  const [revenueRevisionId, setRevenueRevisionId] = useState(initialRevenueRevisionId)
  const [recognitionPolicy, setRecognitionPolicy] = useState(initialRecognitionPolicy)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    const current = new AbortController()
    controller.current = current
    const requestScope = { organizationId: scope.organizationId, dataMode: scope.dataMode }
    void client
      .read(requestScope, planRevisionId, { revenueRevisionId, recognitionPolicy }, current.signal)
      .then((value) => {
        if (current.signal.aborted) return
        if (
          value.recognitionPolicy !== recognitionPolicy ||
          value.scope.organizationId !== requestScope.organizationId ||
          value.scope.dataMode !== requestScope.dataMode ||
          value.plan.revision.id !== planRevisionId ||
          value.plan.revision.organizationId !== requestScope.organizationId ||
          value.plan.revision.dataMode !== requestScope.dataMode ||
          (value.revenue &&
            (value.revenue.revision.organizationId !== requestScope.organizationId ||
              value.revenue.revision.dataMode !== requestScope.dataMode ||
              value.revenue.revision.serviceId !== value.plan.revision.serviceId ||
              value.revenue.revision.definitionRevisionId !==
                value.plan.revision.definitionRevisionId ||
              value.revenue.revision.segmentRevisionId !==
                value.plan.revision.segmentRevisionId)) ||
          (value.revenue?.revision.id ?? undefined) !== revenueRevisionId
        )
          throw new Error('고정 상품과 매출 범위를 확인하지 못했습니다.')
        setView(value)
      })
      .catch((reason) => {
        if (!current.signal.aborted) {
          setView(null)
          setError(platformScreenError(reason).message)
        }
      })
      .finally(() => {
        if (!current.signal.aborted) setBusy(false)
      })
    return () => current.abort()
  }, [
    client,
    scope.organizationId,
    scope.dataMode,
    planRevisionId,
    revenueRevisionId,
    recognitionPolicy,
    attempt,
  ])
  const refresh = async (feedKey: 'standard' | 'refund') => {
    if (!view || busy || !writerEnabled || !view.feed.allowed) return
    const currentView = view
    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setView(null)
    setError('')
    setBusy(true)
    let waitingForRead = false
    try {
      const dataset = await client.refresh(
        scope,
        planRevisionId,
        {
          feedKey,
          recognitionPolicy,
          ...(currentView.revenue ? { datasetId: currentView.revenue.revision.entityId } : {}),
          expectedRevisionId: currentView.revenue?.currentRevisionId ?? null,
          expectedGeneration: currentView.revenue?.currentGeneration ?? 0,
        },
        crypto.randomUUID(),
        current.signal,
      )
      if (current.signal.aborted) return
      if (
        dataset.recordKind !== 'revenue_dataset' ||
        dataset.revision.recordKind !== 'revenue_dataset' ||
        dataset.revision.organizationId !== scope.organizationId ||
        dataset.revision.dataMode !== scope.dataMode ||
        dataset.revision.serviceId !== currentView.plan.revision.serviceId
      )
        throw new Error('매출 자료의 저장 범위를 확인하지 못했습니다.')
      waitingForRead = true
      setRevenueRevisionId(dataset.revision.id)
      onRevenueRevision?.(dataset.revision.id)
      setAttempt((value) => value + 1)
    } catch (reason) {
      if (!current.signal.aborted) setError(platformScreenError(reason).message)
    } finally {
      if (!current.signal.aborted && !waitingForRead) setBusy(false)
    }
  }
  return (
    <EnterpriseShell
      dto={{
        title: '상품 단위 경제성',
        periodLabel: '고정 상품안과 매출 자료',
        dataMode: scope.dataMode,
        actions: { freeze: { reason: '상품 가정과 거래의 관측 범위를 구분합니다.' } },
      }}
      tabs={[]}
      activeArea="cost"
      statusLabel="상품 경제성"
      readOnlyComparison={
        view ? { currency: view.plan.revision.fields.currency, costBasis: 'commercial' } : null
      }
      navHrefs={{
        analysis: `/enterprise/${scope.organizationId}/analysis?dataMode=${scope.dataMode}`,
        home: `/enterprise/${scope.organizationId}/decision-home?dataMode=${scope.dataMode}`,
      }}
    >
      <div className={styles.form}>
        <label>
          매출 인식 기준{' '}
          <select
            aria-label="매출 인식 기준"
            value={recognitionPolicy}
            disabled={busy}
            onChange={(event) => {
              const selected = event.target.value as 'service_period' | 'cash_received'
              setView(null)
              setError('')
              setBusy(true)
              setRecognitionPolicy(selected)
              onRecognitionPolicy?.(selected)
            }}
          >
            <option value="service_period">서비스 기간</option>
            <option value="cash_received">현금 수취</option>
          </select>
        </label>
      </div>
      {error && (
        <ScreenNotice title="상품 경제성을 조회하지 못했습니다">
          <p role="alert">{error}</p>
        </ScreenNotice>
      )}
      {busy && <p role="status">고정 상품과 현재 이용권을 확인하고 있습니다.</p>}
      {!busy && (
        <ScreenAction
          onClick={() => {
            setView(null)
            setError('')
            setBusy(true)
            setAttempt((value) => value + 1)
          }}
        >
          현재 권한으로 다시 조회
        </ScreenAction>
      )}
      {view && (
        <>
          {csvApi && (
            <DecisionCsvDownload
              key={[
                view.plan.revision.payloadHash,
                view.revenue?.revision.payloadHash,
                view.recognitionPolicy,
              ].join(':')}
              label="이 상품 경제성 CSV 내려받기"
              download={(signal) =>
                csvApi.commercial(
                  {
                    scope,
                    planRevisionId,
                    expectedPlanHash: view.plan.revision.payloadHash,
                    recognitionPolicy: view.recognitionPolicy,
                    ...(view.revenue
                      ? {
                          revenueRevisionId: view.revenue.revision.id,
                          expectedRevenueHash: view.revenue.revision.payloadHash,
                        }
                      : {}),
                  },
                  signal,
                )
              }
              onFailure={(reason) => {
                setView(null)
                setError(platformScreenError(reason).message)
              }}
            />
          )}
          <DecisionCommercialScreen
            view={view}
            busy={busy}
            onRefresh={writerEnabled ? (key) => void refresh(key) : undefined}
          />
        </>
      )}
    </EnterpriseShell>
  )
}
