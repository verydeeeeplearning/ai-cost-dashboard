'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerPublicApiCandidatesPanel } from './server-public-api-candidates-panel'
import { useState } from 'react'
import type { BusinessServiceViewDto } from '@/application/enterprise/dtos/services'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { WorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import { EnterpriseApiClient } from '@/infrastructure/api-client/enterprise-api-client'
import { EnterpriseServiceOutcomesApiClient } from '@/infrastructure/api-client/enterprise-service-outcomes-api-client'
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
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import styles from '@/presentation/enterprise/screens.module.css'
const services = new EnterpriseApiClient(serverWorkspaceApi),
  outcomes = new EnterpriseServiceOutcomesApiClient(serverWorkspaceApi)
export function ServerServicePanel({ bootstrap: b }: { bootstrap: ServerWorkspaceBootstrap }) {
  const scope = b.scenario.tca,
    [view, setView] = useState<BusinessServiceViewDto | null>(null),
    [definition, setDefinition] = useState<OutcomeDefinitionRevision | null>(null),
    [requirement, setRequirement] = useState<WorkloadRequirementRevision | null>(null),
    [name, setName] = useState(b.operatingService.revision.name),
    [completion, setCompletion] = useState(b.definitionFields.completionRule ?? ''),
    [confirm, setConfirm] = useState(false)
  const command = useServerCommand(() => {
    setView(null)
    setDefinition(null)
    setRequirement(null)
  })
  const load = (signal: AbortSignal) =>
    services.readService(scope, b.operatingService.service.id, { signal }).then((v) => {
      signal.throwIfAborted()
      setView(v)
    })
  useServerInitialLoad(async (signal) => {
    await load(signal)
    const current = await services.readService(scope, b.operatingService.service.id, { signal })
    signal.throwIfAborted()
    setName(current.revision.name)
    const def = serverRef('definition'),
      req = serverRef('requirement')
    if (def) {
      const v = await outcomes.read(
        scope,
        b.operatingService.service.id,
        def,
        'outcome_definition',
        signal,
      )
      signal.throwIfAborted()
      if ('outcomeKind' in v) {
        setDefinition(v)
        setCompletion(v.completionRule ?? '')
      }
    }
    if (req) {
      const v = await outcomes.read(
        scope,
        b.operatingService.service.id,
        req,
        'requirement',
        signal,
      )
      signal.throwIfAborted()
      if ('definitionRevisionId' in v) setRequirement(v)
    }
  }, command.run)

  const fields = () => ({
    name,
    purpose: b.operatingService.revision.purpose,
    ownerRole: b.operatingService.revision.ownerRole,
    consumerScope: b.operatingService.revision.consumerScope,
    organizationalUnitId: null,
    effectivePeriod: b.operatingService.revision.effectivePeriod,
  })
  return (
    <>
      <ServerPublicApiCandidatesPanel bootstrap={b} />
      <ScreenPanel title="서버 업무 정의·요구 조건">
        <ScreenNotice title="합성 업무 · 실제 고정 개정">
          정의 정정과 업무 활성화를 별도로 저장합니다. 과거 업무와 실적의 고정 참조를 유지합니다.
        </ScreenNotice>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <label className={styles.form}>
          업무 이름
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={styles.form}>
          완료 규칙
          <input value={completion} onChange={(e) => setCompletion(e.target.value)} />
        </label>
        <div className={styles.actions}>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={command.busy || !view || !name.trim()}
            onClick={() =>
              void command.run(async (signal) => {
                if (!view) return
                const input = {
                  fields: fields(),
                  expectedRevisionId: view.revision.id,
                  expectedGeneration: view.service.generation,
                }
                const v = await services.reviseService(
                  scope,
                  view.service.id,
                  input,
                  command.key('service', input),
                  signal,
                )
                signal.throwIfAborted()
                setView(v)
              })
            }
          >
            업무 개정 저장
          </ScreenAction>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={command.busy || !completion.trim()}
            onClick={() =>
              void command.run(async (signal) => {
                const input = {
                  serviceId: b.operatingService.service.id,
                  kind: 'outcome_definition' as const,
                  fields: { ...b.definitionFields, completionRule: completion },
                  parentRevisionId: definition?.id ?? null,
                }
                const v = await outcomes.save(
                  scope,
                  input,
                  command.key('definition', input),
                  signal,
                )
                signal.throwIfAborted()
                if ('outcomeKind' in v) {
                  setDefinition(v)
                  rememberServerRef('definition', v.id)
                  setRequirement(null)
                }
              })
            }
          >
            완료 정의 고정 저장
          </ScreenAction>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={command.busy || !definition}
            onClick={() =>
              void command.run(async (signal) => {
                if (!definition) return
                const input = {
                  serviceId: b.operatingService.service.id,
                  kind: 'requirement' as const,
                  parentRevisionId: requirement?.id ?? null,
                  fields: {
                    definitionRevisionId: definition.id,
                    status: 'complete' as const,
                    period: definition.period,
                    populationId: definition.populationId,
                    unit: definition.unit,
                    minimumQualityScore: null,
                    maximumE2eMs: null,
                    maximumAttempts: 2,
                  },
                }
                const v = await outcomes.save(
                  scope,
                  input,
                  command.key('requirement', input),
                  signal,
                )
                signal.throwIfAborted()
                if ('definitionRevisionId' in v) {
                  setRequirement(v)
                  rememberServerRef('requirement', v.id)
                }
              })
            }
          >
            요구 조건 고정 저장
          </ScreenAction>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={
              command.busy ||
              !view ||
              !definition ||
              !requirement ||
              requirement.definitionRevisionId !== definition.id
            }
            onClick={() => setConfirm(true)}
          >
            고정 조건으로 업무 활성화
          </ScreenAction>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={command.busy}
            onClick={() => void command.run(load)}
          >
            현재 권한으로 업무 다시 조회
          </ScreenAction>
        </div>
        {view && (
          <p data-testid="service-revision">
            업무 {view.service.id} · 개정 {view.revision.id} · 세대 {view.service.generation} · 상태{' '}
            {view.revision.lifecycleState} · 채택 정의{' '}
            {view.revision.outcomeDefinitionRevisionIds.join(', ') || '없음'}
          </p>
        )}
        {definition && (
          <p data-testid="definition-revision">
            완료 정의 {definition.id} · 개정 {definition.revisionNo} · {definition.completionRule}
          </p>
        )}
        {requirement && (
          <p>
            요구 개정 {requirement.id} · 정의 {requirement.definitionRevisionId}
          </p>
        )}
        <ScreenDialog open={confirm} title="업무 활성화 확인" onCancel={() => setConfirm(false)}>
          <p>현재 서비스 세대와 고정 완료 정의·요구 조건을 서버에서 다시 확인합니다.</p>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            onClick={() => setConfirm(false)}
          >
            활성화 취소
          </ScreenAction>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={command.busy}
            onClick={() => {
              setConfirm(false)
              void command.run(async (signal) => {
                if (!view || !definition || !requirement) return
                const input = {
                  fields: {
                    ...fields(),
                    lifecycleState: 'active' as const,
                    outcomeDefinitionRevisionIds: [definition.id],
                    requirementRevisionId: requirement.id,
                  },
                  expectedRevisionId: view.revision.id,
                  expectedGeneration: view.service.generation,
                }
                const v = await services.reviseService(
                  scope,
                  view.service.id,
                  input,
                  command.key('activate', input),
                  signal,
                )
                signal.throwIfAborted()
                setView(v)
              })
            }}
          >
            활성화 저장 확인
          </ScreenAction>
        </ScreenDialog>
      </ScreenPanel>
    </>
  )
}
