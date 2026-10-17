'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import { Decimal } from '@/domain/value-objects/decimal'
import type {
  WorkloadRegistrationView,
  WorkloadBindingView,
  WorkloadSplitView,
} from '@/application/enterprise/dtos/workload-mapping'
import { EnterpriseWorkloadMappingApiClient } from '@/infrastructure/api-client/enterprise-workload-mapping-api-client'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/screens.module.css'
const api = new EnterpriseWorkloadMappingApiClient(serverWorkspaceApi)
export function ServerWorkloadPanel({ bootstrap: b }: { bootstrap: ServerWorkspaceBootstrap }) {
  const scope = b.scenario.tca,
    [registration, setRegistration] = useState<WorkloadRegistrationView | null>(null),
    [binding, setBinding] = useState<WorkloadBindingView | null>(null),
    [split, setSplit] = useState<WorkloadSplitView | null>(null),
    [share, setShare] = useState('0.75'),
    [reason, setReason] = useState('합성 문의 수량의 명시적 분할 가정')
  const command = useServerCommand(() => {
    setRegistration(null)
    setBinding(null)
    setSplit(null)
  })
  const load = async (signal: AbortSignal, restoreDraft = false) => {
    await api.source(scope, b.projectId, b.scenarioRevisionId, signal)
    const w = serverRef('workload')
    if (w) {
      const r = await api.registration(scope, w, b.scenarioRevisionId, signal)
      signal.throwIfAborted()
      setRegistration(r)
    }
    const s = serverRef('split')
    if (s) {
      const r = await api.readSplit(scope, s, undefined, signal)
      signal.throwIfAborted()
      setSplit(r)
      if (restoreDraft) {
        setShare(r.revision.allocations[0]?.share ?? '0')
        setReason(r.revision.reason)
      }
    }
    const a = serverRef('binding')
    if (a) {
      const r = await api.readBinding(scope, a, undefined, signal)
      signal.throwIfAborted()
      setBinding(r)
    }
  }
  useServerInitialLoad((signal) => load(signal, true), command.run)
  const fields = () => {
    if (!registration) throw new Error('고정 작업량 등록이 필요합니다.')
    const ratio = Decimal.parse(share),
      quantity = Decimal.parse(registration.quantity.value),
      allocated = quantity.times(ratio)
    return {
      projectId: b.projectId,
      projectWorkloadId: registration.projectWorkloadId,
      scenarioRevisionId: b.scenarioRevisionId,
      allocations: [
        {
          serviceId: b.operatingService.service.id,
          serviceRevisionId: b.operatingService.revision.id,
          quantity: allocated.toString(),
          share,
        },
      ],
      unallocatedQuantity: quantity.minus(allocated).toString(),
      unallocatedShare: Decimal.ONE.minus(ratio).toString(),
      evidence: b.mappingEvidence,
      reason,
    }
  }
  return (
    <ScreenPanel title="서버 작업량 등록·명시적 분할">
      <ScreenNotice title="고정 계산 원천 · 선언한 합성 수량">
        기존 프로젝트·시나리오의 고정 inputHash와 개정을 확인합니다. 등록 수량은 실제 관측이 아닌
        가정입니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <p>
        원천 프로젝트 {b.projectId} · 시나리오 개정 {b.scenarioRevisionId} · 원천 지문{' '}
        {b.workloadSource.inputHash}
      </p>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy || !!command.error || !!registration}
        onClick={() =>
          void command.run(async (signal) => {
            const source = await api.source(scope, b.projectId, b.scenarioRevisionId, signal)
            if (!source.scenarioHeadRevisionId || !source.templateWorkloadIds[0])
              throw new Error('고정 원천이 준비되지 않았습니다.')
            const input = {
              projectId: b.projectId,
              scenarioRevisionId: b.scenarioRevisionId,
              expectedScenarioHeadRevisionId: source.scenarioHeadRevisionId,
              expectedInputHash: source.inputHash,
              templateWorkloadId: source.templateWorkloadIds[0],
              quantity: {
                value: '20000',
                unit: 'item' as const,
                period: b.operatingFields.model.period,
                populationId: b.operatingFields.model.populationId,
              },
              assumptionReason: reason,
            }
            const r = await api.register(scope, input, command.key('registration', input), signal)
            signal.throwIfAborted()
            setRegistration(r)
            rememberServerRef('workload', r.projectWorkloadId)
          })
        }
      >
        합성 작업량 고정 등록
      </ScreenAction>
      <label className={styles.form}>
        업무 배분 비율
        <input value={share} onChange={(e) => setShare(e.target.value)} />
      </label>
      <label className={styles.form}>
        분할 근거
        <input value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy || !registration || !reason.trim()}
        onClick={() =>
          void command.run(async (signal) => {
            const input = fields()
            const r = split
              ? await api.reviseSplit(
                  scope,
                  split.policy.id,
                  input,
                  split.revision.id,
                  split.policy.generation,
                  command.key('split-revise', { input, revision: split.revision.id }),
                  signal,
                )
              : await api.createSplit(scope, input, command.key('split-create', input), signal)
            signal.throwIfAborted()
            setSplit(r)
            rememberServerRef('split', r.policy.id)
          })
        }
      >
        분할 정책 개정 저장
      </ScreenAction>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy || !split || !registration}
        onClick={() =>
          void command.run(async (signal) => {
            if (!split) return
            const { reason: unused, ...base } = fields()
            void unused
            const input = { ...base, splitPolicyRevisionId: split.revision.id }
            const r = binding
              ? await api.reviseBinding(
                  scope,
                  binding.binding.id,
                  input,
                  binding.revision.id,
                  binding.binding.generation,
                  command.key('binding-revise', { input, revision: binding.revision.id }),
                  signal,
                )
              : await api.createBinding(scope, input, command.key('binding-create', input), signal)
            signal.throwIfAborted()
            setBinding(r)
            rememberServerRef('binding', r.binding.id)
          })
        }
      >
        고정 정책으로 업무 매핑 저장
      </ScreenAction>
      {registration && (
        <p>
          가정 등록 {registration.projectWorkloadId} · 수량 {registration.quantity.value} · 선언
          근거 {registration.assumptionReason}
        </p>
      )}
      {split && (
        <p data-testid="split-revision">
          분할 개정 {split.revision.id} · 세대 {split.policy.generation} · 미배분{' '}
          {split.revision.unallocatedQuantity}
        </p>
      )}
      {binding && (
        <p data-testid="binding-revision">
          매핑 개정 {binding.revision.id} · 세대 {binding.binding.generation} · 업무 배분{' '}
          {binding.revision.allocations.map((x) => x.quantity).join(', ')} · 미배분{' '}
          {binding.revision.unallocatedQuantity} · 분할 참조{' '}
          {binding.revision.splitPolicyRevisionId}
        </p>
      )}
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 매핑 다시 조회
      </ScreenAction>
    </ScreenPanel>
  )
}
