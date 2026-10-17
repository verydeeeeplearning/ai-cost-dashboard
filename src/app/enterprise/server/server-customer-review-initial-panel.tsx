'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import {
  customerReviewCreateBody,
  readCustomerReviewPublicDraft,
} from './customer-review-public-reference-draft'
import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { EnterpriseEvidenceFixtureId } from '@/application/enterprise/evidence-demo-fixtures'
import { EnterpriseCustomerReviewApiClient } from '@/infrastructure/api-client/enterprise-customer-review-api-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenLink,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  rememberServerRef,
  serverRef,
  localSyntheticToken,
} from './server-workspace-session'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
const client = new EnterpriseCustomerReviewApiClient(serverWorkspaceApi)
export function ServerCustomerReviewInitialPanel({
  fixtureId,
}: {
  fixtureId: EnterpriseEvidenceFixtureId
}) {
  const [scope, setScope] = useState<EnterpriseScopeDto | null>(null),
    [view, setView] = useState<EnterpriseCustomerReview | null>(null),
    [confirm, setConfirm] = useState(false),
    [publicText, setPublicText] = useState('[]'),
    [publicOptions, setPublicOptions] = useState<
      ServerWorkspaceBootstrap['customerPublicReferences']
    >([])
  const publicReferences = readCustomerReviewPublicDraft(publicText)
  const publicDraftKey = (organizationId: string) =>
    `enterprise-customer-public:${organizationId}:${fixtureId}`
  const changePublicText = (text: string) => {
    setPublicText(text)
    if (scope) sessionStorage.setItem(publicDraftKey(scope.organizationId), text)
  }
  const command = useServerCommand(() => {
    setView(null)
    setConfirm(false)
  })
  const load = async (signal: AbortSignal) => {
    if (!(await localSyntheticToken())) throw new Error('전용 합성 서버가 필요합니다.')
    const response = await fetch('/__ui-fixture/bootstrap', { signal, cache: 'no-store' })
    if (!response.ok) throw new Error('서버 조직 범위 조회가 필요합니다.')
    const b = (await response.json()) as ServerWorkspaceBootstrap,
      next = { organizationId: b.scenario.tca.organizationId, dataMode: 'customer' as const }
    signal.throwIfAborted()
    setScope(next)
    setPublicOptions(b.customerPublicReferences ?? [])
    setPublicText(sessionStorage.getItem(publicDraftKey(next.organizationId)) ?? '[]')
    const id = serverRef('customerReview')
    if (id) {
      const fixed = await client.read(next, id, signal)
      signal.throwIfAborted()
      setView(fixed)
    }
  }
  useServerInitialLoad(load, command.run)
  const create = () =>
    command.run(async (signal) => {
      if (!scope) throw new Error('서버 조직 범위가 필요합니다.')
      const body = customerReviewCreateBody(fixtureId, publicText),
        signature = JSON.stringify(body)
      const previous = serverRef('customerReviewCommand'),
        previousFixture = serverRef('customerReviewCommandFixture'),
        previousOrg = serverRef('customerReviewCommandOrganization')
      const key =
        previous &&
        previousFixture === fixtureId &&
        previousOrg === scope.organizationId &&
        (serverRef('customerReviewCommandBody') === signature ||
          (!serverRef('customerReviewCommandBody') && !body.publicReferences))
          ? previous
          : crypto.randomUUID()
      // 저장 뒤 응답을 놓쳐도 방문/재시도에서 같은 논리 명령 키를 유지한다. 내부값·관측·권한은 저장하지 않는다.
      rememberServerRef('customerReviewCommand', key)
      rememberServerRef('customerReviewCommandFixture', fixtureId)
      rememberServerRef('customerReviewCommandOrganization', scope.organizationId)
      rememberServerRef('customerReviewCommandBody', signature)
      const saved = await client.create(scope, body, key, signal),
        fixed = await client.read(scope, saved.id, signal)
      signal.throwIfAborted()
      rememberServerRef('customerReview', fixed.id)
      setView(fixed)
      setConfirm(false)
    })
  return (
    <ScreenPanel title="서버 초기 고객 입력서 저장">
      <ScreenNotice title="초기 입력서 · 고객 연결 보류">
        합성 구조의 필요한 자료와 역할만 새 서버 공간에 저장합니다. 내부 금액·관측·승인·mock 초안을
        복사하지 않습니다. 실제 고객 연결은 보류하며, 고정 typed 자료 교체·새 평가는 아래에서 별도로
        확인합니다. 서버 writer가 비활성이면 저장을 거부합니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <p>
        선택 구조 {fixtureId} · {scope?.dataMode ?? '범위 조회 중'}
      </p>
      <fieldset disabled={command.busy || !scope}>
        <legend>공개 고정 참고자료</legend>
        <p>
          확인한 공개 자료의 포인터만 선택합니다. 가격·성능·환율을 고객 내부 값으로 복사하지 않으며
          원문 권리를 승인하지 않습니다.
        </p>
        {publicOptions?.map(({ reference, fixed }) => (
          <label key={JSON.stringify(reference)}>
            <input
              type="checkbox"
              aria-label={`공개 고정 참조 · ${fixed.itemId}`}
              disabled={publicReferences === null}
              checked={
                publicReferences?.some((r) => JSON.stringify(r) === JSON.stringify(reference)) ??
                false
              }
              onChange={(e) => {
                if (!publicReferences) return
                changePublicText(
                  JSON.stringify(
                    e.target.checked
                      ? [...publicReferences, reference]
                      : publicReferences.filter(
                          (r) => JSON.stringify(r) !== JSON.stringify(reference),
                        ),
                    null,
                    2,
                  ),
                )
              }}
            />
            {fixed.kind} · {fixed.itemId} · 기준일 {fixed.asOf} · 권리 {fixed.rights} ·
            manual_reference_only
            <ScreenLink href={fixed.sourceLocation}>공개 고정 참조 출처</ScreenLink>
          </label>
        ))}
        <label>
          공개 고정 참조 목록
          <textarea
            aria-label="공개 고정 참조 목록"
            value={publicText}
            onChange={(e) => changePublicText(e.target.value)}
          />
        </label>
        {publicReferences === null && (
          <p role="alert">공개 참조 목록을 확인해 주세요. 초안은 보존되며 저장할 수 없습니다.</p>
        )}
        <p>선택 포인터 {publicReferences?.length ?? '형식 확인 필요'}개 · 금액 복제 없음</p>
      </fieldset>
      <ScreenAction
        unavailable={command.busy || !scope || publicReferences === null}
        unavailableReason={
          command.busy
            ? '요청을 처리하고 있습니다.'
            : !scope
              ? '자료 범위를 먼저 고정하세요.'
              : '현재 권한으로 공개 근거를 먼저 조회하세요.'
        }
        onClick={() => setConfirm(true)}
      >
        새 서버 초기 입력서 저장 확인
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 서버 입력서 다시 조회
      </ScreenAction>
      {command.error && (
        <ScreenAction
          unavailable={command.busy || !scope || publicReferences === null}
          unavailableReason={
            command.busy
              ? '요청을 처리하고 있습니다.'
              : !scope
                ? '자료 범위를 먼저 고정하세요.'
                : '현재 권한으로 공개 근거를 먼저 조회하세요.'
          }
          onClick={() => void create()}
        >
          같은 명령으로 초기 입력서 재시도
        </ScreenAction>
      )}
      {view && (
        <div data-testid="server-customer-review-initial">
          <p>
            서버 입력서 {view.id} · 개정 {view.revisionId} · hash {view.payloadHash}
          </p>
          <p>
            {view.dataMode} · {view.status} · {view.resultState} · 고객 연결{' '}
            {view.customerConnection}
          </p>
          <p>
            내부값 {Object.keys(view.internalValues).length}개 · 관측 {view.observations.length}개 ·
            공개 pointer {view.publicReferences.length}개 · 합성 의존{' '}
            {String(view.syntheticDependency)}
          </p>
          <p>
            감사 전용 원본 {view.derivedFrom.fixtureRevisionId} · {view.derivedFrom.relationship} ·
            금액·성과 미산정
          </p>
          {!!view.publicReferences.length && (
            <ul aria-label="저장된 공개 고정 참조">
              {view.publicReferences.map((ref) => (
                <li key={JSON.stringify(ref)}>{JSON.stringify(ref)} · manual_reference_only</li>
              ))}
            </ul>
          )}
          <ul>
            {view.requirements.map((need) => (
              <li key={need.key}>
                {need.question} · {need.ownerRole} · {need.status} · {need.missingReason} · 필요
                필드 {need.requiredFields.join(' / ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      <ScreenDialog
        open={confirm}
        title="서버 초기 입력서 저장 확인"
        onCancel={() => setConfirm(false)}
      >
        <p>
          {fixtureId}의 구조와 미입수 목록만 서버에 저장합니다. 합성 내부 값·실적·승인을 고객 자료로
          운반하지 않습니다. 같은 명령을 재시도하면 원래 입력서를 조회합니다.
        </p>
        <ScreenAction onClick={() => setConfirm(false)}>서버 초기 입력서 저장 취소</ScreenAction>
        <ScreenAction
          unavailable={command.busy || publicReferences === null}
          unavailableReason={
            command.busy
              ? '요청을 처리하고 있습니다.'
              : '현재 권한으로 공개 근거를 먼저 조회하세요.'
          }
          onClick={() => void create()}
        >
          서버 초기 입력서 생성
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
