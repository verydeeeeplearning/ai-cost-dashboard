'use client'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  PlatformApiError,
  type PlatformApiClient,
} from '@/infrastructure/api-client/platform-api-client'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'
import type {
  SupplyChainAnalysisRequest,
  SupplyChainFreezeRequest,
} from '@/application/enterprise/dtos/supply-chain-commands'
import type { SupplyChainEvidenceSelection } from '@/application/enterprise/dtos/supply-chain-evidence-selection'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { DecisionAnalysisApiClient } from '@/infrastructure/api-client/decision-analysis-api-client'
import { DecisionWorkspaceApiClient } from '@/infrastructure/api-client/decision-workspace-api-client'
import { DecisionSupplyChainComparison } from './decision-supply-chain-comparison'
import { DecisionWorkspaceRecord } from './decision-workspace-record'
import { PublicAnalysisClient } from './public-analysis-client'
import { PublicEvidenceTransfer } from './public-evidence-transfer'
import { SideDrawer } from '@/presentation/components/side-drawer'
import { ScreenAction, ScreenLink, ScreenPanel } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'

export interface SupplyChainWorkspaceProps {
  readonly api: PlatformApiClient
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly identityKey: string
  readonly canEvaluate: boolean
  readonly canRecord?: boolean
  readonly frozenEvaluationId?: string | null
  readonly expectedFingerprint?: string
  readonly scenarioIds?: readonly string[]
  readonly onFrozen: (value: StoredSupplyChainEvaluation) => void
}
function shouldRequestRun(value: DecisionAnalysisJobView) {
  if (value.state === 'queued') return true
  if (value.state !== 'running' || value.leaseUntil === null) return false
  const leaseUntil = Date.parse(value.leaseUntil)
  return Number.isFinite(leaseUntil) && leaseUntil <= Date.now()
}
export function DecisionSupplyChainWorkspace(props: SupplyChainWorkspaceProps) {
  const key = canonicalJson([
    props.identityKey,
    props.scope,
    props.caseId,
    props.canEvaluate,
    props.canRecord ?? false,
    props.frozenEvaluationId ?? null,
    props.expectedFingerprint ?? null,
    props.scenarioIds ?? [],
  ])
  return <SupplyChainTarget key={key} {...props} />
}
function SupplyChainTarget(props: SupplyChainWorkspaceProps) {
  const cases = useMemo(() => new EnterpriseDecisionApiClient(props.api), [props.api])
  const jobs = useMemo(() => new DecisionAnalysisApiClient(props.api), [props.api])
  const workspace = useMemo(() => new DecisionWorkspaceApiClient(props.api), [props.api])
  const [current, setCurrent] = useState<DecisionCaseViewDto | null>(null)
  const [job, setJob] = useState<DecisionAnalysisJobView | null>(null)
  const [previousResult, setPreviousResult] = useState<SupplyChainComparisonDto | null>(null)
  const [frozen, setFrozen] = useState<StoredSupplyChainEvaluation | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'analysis' | 'freeze' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [publicOpen, setPublicOpen] = useState(false)
  const [selection, setSelection] = useState<SupplyChainEvidenceSelection | null>(null)
  const mutation = useRef<AbortController | null>(null)
  const enqueueAttempt = useRef<{ key: string; input: SupplyChainAnalysisRequest } | null>(null)
  const freezeAttempt = useRef<{ key: string; input: SupplyChainFreezeRequest } | null>(null)
  const inScope = (value: EnterpriseScope) =>
    value.organizationId === props.scope.organizationId && value.dataMode === props.scope.dataMode
  const checkCase = (value: DecisionCaseViewDto) => {
    if (
      !inScope(value.decisionCase) ||
      !inScope(value.revision) ||
      value.decisionCase.id !== props.caseId ||
      value.revision.entityId !== props.caseId ||
      value.decisionCase.currentRevisionId !== value.revision.id
    )
      throw new Error('현재 안건과 다른 응답입니다. 안건을 다시 조회하세요.')
    return value
  }
  const checkFixed = (value: StoredSupplyChainEvaluation, expectedFingerprint?: string) => {
    const doc = value.document
    if (
      !inScope(value) ||
      doc.format !== 'ai-cost-dashboard/token-supply-chain-evaluation' ||
      doc.version !== 1 ||
      doc.engineVersion !== 'token-supply-chain/1' ||
      !inScope(doc.result.context) ||
      doc.result.context.caseId !== props.caseId ||
      value.caseRevisionId !== doc.result.context.caseRevisionId ||
      doc.inputManifest.input.caseRevisionId !== value.caseRevisionId ||
      doc.inputManifest.input.caseId !== props.caseId ||
      doc.inputManifest.receipt.projectionHash !== doc.result.projectionHash ||
      doc.inputManifest.receipt.sourceManifestHash !== doc.result.sourceManifestHash ||
      (expectedFingerprint && doc.fingerprint !== expectedFingerprint)
    )
      throw new Error('고정 문서의 안건·형식·근거가 다릅니다. 현재 자료를 다시 조회하세요.')
    return value
  }
  const failed = (cause: unknown) => {
    setError(platformScreenError(cause).message)
    if (
      cause instanceof PlatformApiError &&
      ([401, 403, 404, 410].includes(cause.status) ||
        [
          'EVIDENCE_ACCESS_REVOKED',
          'EVIDENCE_UNAVAILABLE',
          'VALIDATION_BLOCKED',
          'VALIDATION_STALE',
          'INTEGRITY_VIOLATION',
          'STALE_REVISION',
          'REVISION_CONFLICT',
          'FINGERPRINT_CHANGED',
          'COMPARISON_SCOPE_MISMATCH',
          'DATA_MODE_MISMATCH',
        ].includes(cause.code))
    ) {
      setCurrent(null)
      setJob(null)
      setPreviousResult(null)
      setFrozen(null)
      setPublicOpen(false)
      setSelection(null)
    }
  }
  const readTarget = useEffectEvent(async (controller: AbortController) => {
    try {
      const [value, saved] = await Promise.all([
        cases.read(props.scope, props.caseId, { signal: controller.signal }),
        props.frozenEvaluationId
          ? workspace.readSupplyChain(
              props.scope,
              props.caseId,
              props.frozenEvaluationId,
              controller.signal,
            )
          : Promise.resolve(null),
      ])
      controller.signal.throwIfAborted()
      const checked = checkCase(value),
        checkedSaved = saved ? checkFixed(saved, props.expectedFingerprint) : null
      if (saved && saved.id !== props.frozenEvaluationId)
        throw new Error('요청한 고정 문서와 다른 응답입니다.')
      setCurrent(checked)
      setFrozen(checkedSaved)
    } catch (cause) {
      if (!controller.signal.aborted) failed(cause)
    }
  })
  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => {
      if (!controller.signal.aborted) void readTarget(controller)
    })
    return () => {
      controller.abort()
      mutation.current?.abort()
    }
  }, [attempt])
  const readAgain = () => {
    mutation.current?.abort()
    mutation.current = null
    enqueueAttempt.current = null
    freezeAttempt.current = null
    setCurrent(null)
    setJob(null)
    setPreviousResult(null)
    setFrozen(null)
    setSelection(null)
    setPublicOpen(false)
    setBusy(null)
    setError('')
    setAttempt((value) => value + 1)
  }
  const checkJob = (value: DecisionAnalysisJobView, revision: string) => {
    if (
      !inScope(value) ||
      value.input.analysisKind !== 'supply_chain_comparison' ||
      value.input.format !== 'token-supply-chain-draft' ||
      value.input.version !== 1 ||
      !inScope(value.input) ||
      value.input.caseId !== props.caseId ||
      value.input.caseRevisionId !== revision
    )
      throw new Error('현재 안건과 다른 분석 응답입니다. 다시 조회하세요.')
    if (value.result) {
      const result = value.result
      if (
        result.version !== 2 ||
        result.analysisKind !== 'supply_chain_comparison' ||
        result.output.analysisKind !== 'supply_chain_comparison' ||
        !inScope(result) ||
        result.jobId !== value.jobId ||
        result.inputHash !== value.inputHash ||
        result.engineArtifactHash !== value.input.engineArtifactHash ||
        !inScope(result.output.document.context) ||
        result.output.document.context.caseId !== props.caseId ||
        result.output.document.context.caseRevisionId !== revision ||
        result.output.document.sourceManifestHash !== value.input.sourceManifestHash
      )
        throw new Error('분석 결과의 입력·출처가 다릅니다. 다시 조회하세요.')
    }
    if (value.state === 'completed' && !value.result)
      throw new Error('완료 분석의 결과가 없습니다.')
    return value
  }
  const analyze = async () => {
    if (
      mutation.current ||
      !props.canEvaluate ||
      !current ||
      current.decisionCase.archivedAt !== null
    )
      return
    const costBasis = current.revision.costBasis
    if (costBasis !== 'cash' && costBasis !== 'period_cost') return
    const controller = new AbortController(),
      revision = current.revision.id
    mutation.current = controller
    setBusy('analysis')
    setError('')
    if (job?.state === 'completed' && job.result?.output.analysisKind === 'supply_chain_comparison')
      setPreviousResult(job.result.output.document)
    try {
      enqueueAttempt.current ??= {
        key: crypto.randomUUID(),
        input: {
          contractVersion: 'token-supply-chain/1',
          expectedCaseRevisionId: revision,
          expectedCostBasis: costBasis,
          ...(props.scenarioIds ? { scenarioIds: props.scenarioIds } : {}),
        },
      }
      let value =
        job && ['queued', 'running'].includes(job.state)
          ? await jobs.read(props.scope, job.jobId, controller.signal)
          : await cases.enqueueSupplyChainAnalysis(
              props.scope,
              props.caseId,
              enqueueAttempt.current.input,
              enqueueAttempt.current.key,
              controller.signal,
            )
      controller.signal.throwIfAborted()
      checkJob(value, revision)
      setJob(value)
      enqueueAttempt.current = null
      if (shouldRequestRun(value))
        value = await jobs.run(props.scope, value.jobId, controller.signal)
      while (['queued', 'running'].includes(value.state)) {
        checkJob(value, revision)
        setJob(value)
        await new Promise<void>((resolve, reject) => {
          const onAbort = () => {
            clearTimeout(timer)
            reject(controller.signal.reason)
          }
          const timer = setTimeout(() => {
            controller.signal.removeEventListener('abort', onAbort)
            resolve()
          }, 2000)
          controller.signal.addEventListener('abort', onAbort, { once: true })
          if (controller.signal.aborted) onAbort()
        })
        value = await jobs.read(props.scope, value.jobId, controller.signal)
        controller.signal.throwIfAborted()
        checkJob(value, revision)
        if (shouldRequestRun(value))
          value = await jobs.run(props.scope, value.jobId, controller.signal)
      }
      controller.signal.throwIfAborted()
      checkJob(value, revision)
      setJob(value)
      setFrozen(null)
      freezeAttempt.current = null
      if (value.state !== 'completed')
        throw new Error(
          value.state === 'cancelled'
            ? '분석이 취소되었습니다. 현재 안건에서 다시 분석하세요.'
            : '분석에 실패했습니다. 현재 자료를 확인하고 다시 분석하세요.',
        )
      setPreviousResult(null)
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof PlatformApiError && cause.status < 500 && cause.status !== 429)
          enqueueAttempt.current = null
        failed(cause)
      }
    } finally {
      if (mutation.current === controller) {
        mutation.current = null
        setBusy(null)
      }
    }
  }
  const result =
    job?.result?.output.analysisKind === 'supply_chain_comparison'
      ? job.result.output.document
      : null
  const showingPrevious = !frozen && previousResult !== null
  const value = frozen?.document.result ?? result ?? previousResult
  const freeze = async () => {
    if (
      mutation.current ||
      !props.canEvaluate ||
      !current ||
      !job ||
      !result ||
      showingPrevious ||
      job.state !== 'completed' ||
      frozen ||
      current.revision.id !== result.context.caseRevisionId
    )
      return
    const controller = new AbortController()
    mutation.current = controller
    setBusy('freeze')
    setError('')
    try {
      freezeAttempt.current ??= {
        key: crypto.randomUUID(),
        input: {
          contractVersion: 'token-supply-chain/1',
          expectedCaseRevisionId: current.revision.id,
          completedJobId: job.jobId,
          expectedInputHash: job.inputHash,
          expectedResultHash: job.result!.resultHash,
          expectedProjectionHash: result.projectionHash,
          expectedSourceManifestHash: result.sourceManifestHash,
        },
      }
      const saved = await cases.freezeSupplyChainEvaluation(
        props.scope,
        props.caseId,
        freezeAttempt.current.input,
        freezeAttempt.current.key,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      checkFixed(saved)
      const receipt = saved.document.inputManifest.receipt
      if (
        receipt.jobId !== job.jobId ||
        receipt.resultId !== job.result!.id ||
        receipt.inputHash !== job.inputHash ||
        receipt.resultHash !== job.result!.resultHash ||
        receipt.resultPayloadHash !== job.result!.payloadHash ||
        receipt.projectionHash !== result.projectionHash ||
        receipt.sourceManifestHash !== result.sourceManifestHash
      )
        throw new Error('고정 응답의 분석 근거가 다릅니다. 다시 조회하세요.')
      freezeAttempt.current = null
      setFrozen(saved)
      props.onFrozen(saved)
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof PlatformApiError && cause.status < 500 && cause.status !== 429)
          freezeAttempt.current = null
        failed(cause)
      }
    } finally {
      if (mutation.current === controller) {
        mutation.current = null
        setBusy(null)
      }
    }
  }
  const headChanged = value && current?.revision.id !== value.context.caseRevisionId
  return (
    <div>
      <ScreenPanel title="공급망 의사결정">
        <p>등록된 업무 결과·전체 유료 시도·공개 근거를 같은 안건에서 비교합니다.</p>
        {error && <p role="alert">{error}</p>}
        {!current && !error && <p role="status">현재 안건과 조회 권리를 확인하고 있습니다.</p>}
        <ScreenAction
          unavailable={busy !== null}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={readAgain}
        >
          현재 안건 다시 조회
        </ScreenAction>
        {current && (
          <>
            <p>
              {current.revision.name} · 현재 개정 {current.revision.revisionNo}
            </p>
            <ScreenAction
              unavailable={
                !props.canEvaluate || busy !== null || current.decisionCase.archivedAt !== null
              }
              unavailableReason={
                busy !== null
                  ? '현재 요청을 처리하고 있습니다.'
                  : current.decisionCase.archivedAt !== null
                    ? '보관한 안건입니다. 현재 검토할 안건을 선택하세요.'
                    : '현재 안건의 분석 권한이 필요합니다.'
              }
              onClick={() => void analyze()}
            >
              {job && ['queued', 'running'].includes(job.state)
                ? '분석 상태 다시 확인'
                : '현재 자료로 공급망 비교'}
            </ScreenAction>
            <ScreenAction
              unavailable={busy !== null}
              unavailableReason={'요청을 처리하고 있습니다.'}
              onClick={() => setPublicOpen(true)}
            >
              공개 근거에서 후보 찾기
            </ScreenAction>
          </>
        )}
        {busy === 'analysis' && <p role="status">고정 입력으로 공급망 대안을 비교하고 있습니다.</p>}
        {headChanged && (
          <p>
            현재 안건 개정이 바뀌었습니다. 이 고정 문서는 이력으로 보관하며 현재 개정에서 다시
            분석하세요.
          </p>
        )}
      </ScreenPanel>
      {showingPrevious && current && (
        <p role="status">
          이전에 검증한 완료 결과입니다. 새 분석 결과가 아니며 새 작업의 고정·선택에 사용할 수
          없습니다.
        </p>
      )}
      {value && current && (
        <DecisionSupplyChainComparison
          value={value}
          canFreeze={
            props.canEvaluate &&
            busy === null &&
            !frozen &&
            !showingPrevious &&
            !headChanged &&
            job?.state === 'completed'
          }
          busy={busy === 'freeze'}
          freezeReason={
            frozen
              ? '이미 고정된 검토 문서입니다. 선택·승인·적용과 구분합니다.'
              : headChanged
                ? '현재 개정으로 다시 분석해야 합니다.'
                : undefined
          }
          onFreeze={() => void freeze()}
        />
      )}
      {frozen && current && (
        <>
          <ScreenLink
            href={`/enterprise/${props.scope.organizationId}/decision-cases/${props.caseId}/review?${new URLSearchParams(
              {
                dataMode: props.scope.dataMode,
                contractVersion: 'token-supply-chain/1',
                evaluationRunId: frozen.id,
                fingerprint: frozen.document.fingerprint,
              },
            )}`}
          >
            이 고정 공급망 문서로 결정 검토
          </ScreenLink>
          <DecisionWorkspaceRecord
            api={props.api}
            view={frozen}
            canRecord={props.canRecord === true && busy === null && !headChanged}
            onDenied={failed}
          />
        </>
      )}
      {publicOpen && current && (
        <SideDrawer
          title="공개 근거에서 공급 후보 확인"
          onClose={() => {
            setPublicOpen(false)
            setSelection(null)
          }}
        >
          <PublicAnalysisClient
            organizationId={props.scope.organizationId}
            dataMode={props.scope.dataMode}
            embedded
            onEvidenceSelection={setSelection}
          />
          <PublicEvidenceTransfer
            api={cases}
            scope={props.scope}
            caseId={props.caseId}
            identityKey={props.identityKey}
            canRead
            canWrite={props.canEvaluate}
            expectedCaseRevisionId={current.revision.id}
            expectedGeneration={current.decisionCase.generation}
            requirementRevisionId={current.revision.requirementRevisionId}
            selection={selection}
            onRefreshContext={readAgain}
            onSaved={(receipt) => {
              setCurrent(checkCase(receipt.caseView))
              setJob(null)
              setFrozen(null)
              setSelection(null)
              setPublicOpen(false)
              enqueueAttempt.current = null
              freezeAttempt.current = null
            }}
          />
        </SideDrawer>
      )}
    </div>
  )
}
