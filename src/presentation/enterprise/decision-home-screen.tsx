'use client'

import hierarchy from './decision-hierarchy.module.css'

import { useState } from 'react'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import type {
  DecisionWorkItemDto,
  DecisionWorkAssigneeOptions,
  DecisionWorkItemFilter,
  ManageDecisionWorkItemInput,
} from '@/application/enterprise/dtos/decision-work-items'
import {
  ScreenAction,
  ScreenPanel,
  ScreenTable,
  ScreenNotice,
  ScreenLink,
} from './screen-primitives'
import { DecisionAnalysisGraphs } from './decision-analysis-graphs'
import { homeDateTimeInput, homeDateTimeInstant } from './decision-home-date-time'
import styles from './screens.module.css'
import editor from './enterprise-editor.module.css'

const stateNames = {
  open: '확인 필요',
  in_progress: '진행 중',
  waiting: '보류',
  resolved: '해결',
  dismissed: '해제',
} as const
const roleNames: Readonly<Record<string, string>> = {
  viewer: '조회 담당',
  editor: '검토 담당',
  budget_approver: '예산 검토 역할',
  admin: '관리 역할',
  'enterprise-review': '검토 역할',
}
const priorityNames: Readonly<Record<string, string>> = {
  OVERDUE: '기한 경과',
  POLICY_RISK: '정책 위험 확인',
  UPCOMING_DUE: '가까운 기한',
  IMPACT_UNCONFIRMED: '영향 미확인',
  TERMINAL: '검토 종료',
}
const filters: readonly { id: DecisionWorkItemFilter; label: string }[] = [
  { id: 'all', label: '우선 작업' },
  { id: 'mine', label: '내 담당' },
  { id: 'unassigned', label: '역할 미배정' },
  { id: 'overdue', label: '기한 경과' },
]
type Detail = {
  readonly item: DecisionWorkItemDto
  readonly assigneeOptions: DecisionWorkAssigneeOptions
}
export interface DecisionHomeScreenProps {
  readonly dto: DecisionHomeDto
  readonly filter: DecisionWorkItemFilter
  readonly busy: boolean
  readonly locked: boolean
  readonly canManage: boolean
  readonly detail: Detail | null
  readonly conflict: boolean
  readonly uncertain: boolean
  readonly editorVersion: number
  readonly message: string
  readonly onFilter: (filter: DecisionWorkItemFilter) => void
  readonly onNext: () => void
  readonly onRefresh: () => void
  readonly onOpen: (id: string) => void
  readonly onReadCurrent: () => void
  readonly onRetry: () => void
  readonly onManage: (command: ManageDecisionWorkItemInput['command'], reason: string) => void
  readonly onCheckGraphAccess: () => Promise<void>
}
const dateLabel = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(value))
    : '미지정'
const ownerLabel = (item: DecisionWorkItemDto, options: DecisionWorkAssigneeOptions) =>
  item.assignmentStatus === 'assignee_inactive'
    ? '담당자 확인 필요'
    : item.assigneeUserId
      ? (options.users.find((user) => user.userId === item.assigneeUserId)?.displayName ??
        '담당자 정보 미확인')
      : '개인 미배정'
export function DecisionHomeScreen(props: DecisionHomeScreenProps) {
  const { dto, filter, busy, locked, detail } = props,
    summary = dto.workItems.summary
  const unavailableReason = busy
    ? '현재 권한과 작업 자료를 확인하고 있습니다.'
    : props.uncertain
      ? '처리 결과를 확인하지 못했습니다. 같은 변경 요청을 다시 확인하세요.'
      : '다른 변경이 있습니다. 현재 작업을 다시 조회하세요.'
  return (
    <div className={`${styles.stack} ${hierarchy.workspace}`}>
      <section className={hierarchy.summary} aria-label="지금 검토할 작업">
        <h2>어떤 안건을 왜 먼저 검토해야 하나요?</h2>
        <p>
          발생 이유·기한·담당을 확인하고 연결된 안건을 엽니다. 작업 상태 변경은 선택·승인과
          별개입니다.
        </p>
      </section>
      <ScreenNotice title="조회 가능한 결정할 일">
        이번 조회에서 접근 가능한 작업을 서버 우선순위 순서로 보여줍니다.{' '}
        {dto.workItems.coverage.complete
          ? '확인한 범위의 목록입니다.'
          : '일부 범위입니다. 목록 밖 작업의 상태는 미확인입니다.'}{' '}
        금액 영향은 미확인입니다.
      </ScreenNotice>
      <p>확인 시각: {dateLabel(dto.context.checkedAt)} · 서울 시간</p>
      <div className={styles.actions} role="group" aria-label="작업 목록 범위">
        {filters.map((option) => (
          <ScreenAction
            key={option.id}
            unavailable={busy || locked}
            unavailableReason={unavailableReason}
            onClick={() => props.onFilter(option.id)}
          >
            {option.label}
            {summary.all > 0 ? ` (${summary[option.id]})` : ''}
            {filter === option.id ? ' · 현재' : ''}
          </ScreenAction>
        ))}
        <ScreenAction
          unavailable={busy || locked}
          unavailableReason={unavailableReason}
          onClick={props.onRefresh}
        >
          목록 다시 조회
        </ScreenAction>
      </div>
      {props.message && <p role="alert">{props.message}</p>}
      {busy && <p role="status">현재 권한과 작업 자료를 확인하고 있습니다.</p>}
      <div className={styles.twoColumns}>
        <ScreenPanel title="우선 작업">
          {dto.workItems.items.length === 0 ? (
            <p>현재 조건에서 조회 가능한 작업이 없습니다.</p>
          ) : (
            <ScreenTable
              label="우선 작업"
              headings={[
                '작업',
                '우선순위 근거',
                '담당',
                '기한 (서울 시간)',
                '작업 상태',
                '원천 상태',
                '안건',
              ]}
            >
              {dto.workItems.items.map((item) => (
                <tr key={item.workItemId}>
                  <th scope="row">
                    <ScreenAction
                      unavailable={busy || locked}
                      unavailableReason={unavailableReason}
                      onClick={() => props.onOpen(item.workItemId)}
                    >
                      {item.title}
                    </ScreenAction>
                    <p>{item.reason}</p>
                  </th>
                  <td>
                    {item.priority.reasonCodes
                      .map((code) => priorityNames[code] ?? '우선순위 근거 미확인')
                      .join(' · ')}
                  </td>
                  <td>
                    {ownerLabel(item, dto.workItems.assigneeOptions)} ·{' '}
                    {roleNames[item.ownerRole] ?? item.ownerRole}
                  </td>
                  <td>{dateLabel(item.dueAt)}</td>
                  <td>{stateNames[item.state]}</td>
                  <td>
                    {item.sourcesVisibility !== 'complete'
                      ? '일부 근거 미확인'
                      : item.occurrence?.status === 'active'
                        ? '원천 신호 유지'
                        : item.occurrence?.status === 'deferred'
                          ? '원천 신호 보류'
                          : item.occurrence?.status === 'cleared'
                            ? '원천 신호 정상화'
                            : '발생 상태 미확인'}
                  </td>
                  <td>
                    {dto.caseLinks[item.workItemId] ? (
                      <>
                        <ScreenLink href={dto.caseLinks[item.workItemId]!.href}>
                          {dto.caseLinks[item.workItemId]!.name} 안건 열기
                        </ScreenLink>
                        <p>{dto.caseLinks[item.workItemId]!.purpose}</p>
                      </>
                    ) : (
                      '연결 안건 미확인'
                    )}
                  </td>
                </tr>
              ))}
            </ScreenTable>
          )}
          {dto.workItems.nextCursor && (
            <ScreenAction
              unavailable={busy || locked}
              unavailableReason={unavailableReason}
              onClick={props.onNext}
            >
              다음 목록
            </ScreenAction>
          )}
        </ScreenPanel>
        {detail?.item.managementKind === 'review_request' ? (
          <ScreenPanel title="검토 요청 작업">
            <p>담당 변경과 검토 결과는 연결된 고정 안건에서 함께 관리합니다.</p>
            {dto.caseLinks[detail.item.workItemId] ? (
              <ScreenLink href={`${dto.caseLinks[detail.item.workItemId]!.href}#review-requests`}>
                검토 요청 열기
              </ScreenLink>
            ) : (
              <p>현재 접근 가능한 고정 안건 연결이 없습니다.</p>
            )}
          </ScreenPanel>
        ) : detail ? (
          <WorkEditor
            key={`${detail.item.workItemId}:${props.editorVersion}`}
            {...props}
            detail={detail}
          />
        ) : (
          <ScreenPanel title="작업 관리">
            <p>작업을 열면 담당·기한·보류·상태를 확인하고 변경할 수 있습니다.</p>
          </ScreenPanel>
        )}
      </div>
      {dto.trend.status === 'available' ? (
        <>
          <ScreenNotice title="표시 안건의 고정 비용 추이">
            이번 목록에서 서버가 제공한 연결 안건 한 개의 저장 추이입니다. 전사 전체 집계가
            아닙니다. 해당 안건의 고정 평가와 기간을 기준으로 확인하세요.
          </ScreenNotice>
          <h3>{dto.trend.link.name}</h3>
          <p>{dto.trend.link.purpose}</p>
          <ScreenLink href={dto.trend.link.href}>추이의 고정 안건 열기</ScreenLink>
          <p>
            안건 기간: {dateLabel(dto.trend.link.period.start)} ~{' '}
            {dateLabel(dto.trend.link.period.end)} (종료 시각 미포함)
          </p>
          <DecisionAnalysisGraphs
            display="trend_only"
            costGraphs={dto.trend.document}
            sensitivity={null}
            job={null}
            startAvailable={{ cost_graphs: false, sensitivity: false }}
            onStart={() => {}}
            onCheckAccess={props.onCheckGraphAccess}
            alternativeName={() => '대안'}
          />
        </>
      ) : (
        <ScreenPanel title="비용 추이 미확인">
          <p>현재 목록의 연결 안건에서 조회 가능한 저장 비용 추이가 없습니다.</p>
        </ScreenPanel>
      )}
    </div>
  )
}
function WorkEditor(props: DecisionHomeScreenProps & { readonly detail: Detail }) {
  const { item, assigneeOptions } = props.detail
  const [kind, setKind] = useState<ManageDecisionWorkItemInput['command']['kind']>('assign')
  const [role, setRole] = useState(item.ownerRole),
    [person, setPerson] = useState(item.assigneeUserId ?? '')
  const [due, setDue] = useState(item.dueAt ? homeDateTimeInput(item.dueAt) : ''),
    [defer, setDefer] = useState(item.deferUntil ? homeDateTimeInput(item.deferUntil) : '')
  const [state, setState] = useState(''),
    [reason, setReason] = useState(''),
    [validation, setValidation] = useState('')
  const disabled = props.busy || props.uncertain || !props.canManage || !item.canManage
  const members = assigneeOptions.users.filter(
    (user) => role === 'enterprise-review' || user.roles.some((value) => value === role),
  )
  const activePerson = person === '' || members.some((user) => user.userId === person)
  const terminal = item.state === 'resolved' || item.state === 'dismissed'
  const states = terminal
    ? (['open', 'in_progress'] as const)
    : (['open', 'in_progress', 'resolved', 'dismissed'] as const)
  const submit = () => {
    if (disabled || props.conflict || !reason.trim()) return
    try {
      let command: ManageDecisionWorkItemInput['command']
      if (kind === 'assign') {
        if (!activePerson || !assigneeOptions.roles.includes(role))
          throw new Error('현재 선택 가능한 담당과 역할을 확인하세요.')
        command = { kind, ownerRole: role, assigneeUserId: person || null }
      } else if (kind === 'due') command = { kind, dueAt: homeDateTimeInstant(due) }
      else if (kind === 'defer') {
        const until = homeDateTimeInstant(defer)
        if (!until) throw new Error('보류 해제 시각을 입력하세요.')
        command = { kind, deferUntil: until }
      } else {
        if (!states.some((value) => value === state) || state === item.state)
          throw new Error('변경할 작업 상태를 선택하세요.')
        command = { kind, state: state as 'open' | 'in_progress' | 'resolved' | 'dismissed' }
      }
      setValidation('')
      props.onManage(command, reason.trim())
    } catch (error) {
      setValidation(error instanceof Error ? error.message : '변경 내용을 확인하세요.')
    }
  }
  return (
    <ScreenPanel title="작업 관리">
      <h3>{item.title}</h3>
      <p>
        현재 작업 상태: {stateNames[item.state]} · 담당: {ownerLabel(item, assigneeOptions)}
      </p>
      <p>작업의 담당과 상태만 기록합니다. 조직 권한과 안건 선택·승인·지급은 변경하지 않습니다.</p>
      {props.conflict && (
        <ScreenNotice title="초안을 보존했습니다" warning>
          현재 작업을 다시 확인한 뒤 변경 내용을 검토하세요.
        </ScreenNotice>
      )}
      <ScreenAction
        unavailable={props.busy || props.uncertain}
        unavailableReason={
          props.busy
            ? '현재 권한과 작업 자료를 확인하고 있습니다.'
            : '처리 결과를 먼저 확인하세요. 같은 변경 요청을 다시 확인할 수 있습니다.'
        }
        onClick={props.onReadCurrent}
      >
        현재 작업 다시 조회
      </ScreenAction>
      {(!props.canManage || !item.canManage) && (
        <p>현재 작업을 변경할 권한 또는 전체 근거가 필요합니다.</p>
      )}
      <div className={editor.stack}>
        <label>
          변경할 항목
          <select
            value={kind}
            disabled={disabled}
            onChange={(e) => {
              setKind(e.target.value as typeof kind)
              setValidation('')
            }}
          >
            <option value="assign">담당 배정</option>
            <option value="due">기한</option>
            <option value="defer" disabled={terminal}>
              보류
            </option>
            <option value="state">상태</option>
          </select>
        </label>
        {kind === 'assign' && (
          <>
            <label>
              담당 역할
              <select
                value={role}
                disabled={disabled}
                onChange={(e) => {
                  setRole(e.target.value)
                  setPerson('')
                }}
              >
                {!assigneeOptions.roles.includes(role) && (
                  <option value={role} disabled>
                    현재 역할 확인 필요
                  </option>
                )}
                {assigneeOptions.roles.map((value) => (
                  <option key={value} value={value}>
                    {roleNames[value] ?? value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              담당 개인
              <select
                value={person}
                disabled={disabled}
                onChange={(e) => setPerson(e.target.value)}
              >
                <option value="">개인 미배정</option>
                {person && !members.some((user) => user.userId === person) && (
                  <option value={person} disabled>
                    이전 담당자 확인 필요
                  </option>
                )}
                {members.map((user) => (
                  <option key={user.userId} value={user.userId}>
                    {user.displayName}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {kind === 'due' && (
          <label>
            기한 (서울 시간)
            <input
              type="datetime-local"
              step="0.001"
              value={due}
              disabled={disabled}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
        )}
        {kind === 'defer' && (
          <label>
            보류 해제 시각 (서울 시간)
            <input
              type="datetime-local"
              step="0.001"
              value={defer}
              disabled={disabled}
              onChange={(e) => setDefer(e.target.value)}
            />
          </label>
        )}
        {kind === 'state' && (
          <label>
            변경할 상태
            <select value={state} disabled={disabled} onChange={(e) => setState(e.target.value)}>
              <option value="">상태를 선택하세요</option>
              {states
                .filter((value) => value !== item.state)
                .map((value) => (
                  <option key={value} value={value}>
                    {stateNames[value]}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          변경 이유
          <textarea
            value={reason}
            maxLength={1000}
            disabled={disabled}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {validation && <p role="alert">{validation}</p>}
        <ScreenAction
          unavailable={
            disabled || props.conflict || !reason.trim() || (kind === 'assign' && !activePerson)
          }
          unavailableReason={
            props.busy
              ? '변경을 저장하고 있습니다.'
              : props.uncertain
                ? '처리 결과를 확인하지 못했습니다. 같은 변경 요청을 다시 확인하세요.'
                : !props.canManage || !item.canManage
                  ? '현재 작업을 변경할 권한 또는 전체 근거가 필요합니다.'
                  : props.conflict
                    ? '다른 변경이 있습니다. 현재 작업을 다시 조회하세요.'
                    : !reason.trim()
                      ? '변경 이유를 입력하세요.'
                      : '현재 선택 가능한 담당과 역할을 확인하세요.'
          }
          onClick={submit}
        >
          변경 저장
        </ScreenAction>
        {props.uncertain && (
          <ScreenAction
            unavailable={props.busy || !props.canManage}
            unavailableReason={
              props.busy
                ? '처리 결과를 확인하고 있습니다.'
                : '현재 작업을 변경할 권한이 필요합니다.'
            }
            onClick={props.onRetry}
          >
            같은 변경 요청 다시 확인
          </ScreenAction>
        )}
      </div>
    </ScreenPanel>
  )
}
