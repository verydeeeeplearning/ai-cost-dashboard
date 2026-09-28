'use client'

import { useState } from 'react'
import type { AuditEventView } from '@/application/platform/dtos/activity'
import type { MemberDto } from '@/application/platform/use-cases/organizations/list-members'
import { AUDIT_ACTION_LABELS } from '@/presentation/copy'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { PlatformTable } from './platform-table'
import { userDisplayName } from '@/presentation/view-models/user-label'
import styles from './audit-log.module.css'

export interface AuditFilters {
  readonly from: string
  readonly to: string
  readonly actionGroup: string
  readonly actorUserId: string
}

const ACTION_GROUPS = [
  { value: '', label: '전체' },
  { value: 'organization', label: '조직과 초대' },
  { value: 'membership', label: '구성원' },
  { value: 'project', label: '프로젝트' },
  { value: 'scenario', label: '시나리오' },
  { value: 'calculation', label: '계산' },
  { value: 'budget', label: '예산' },
  { value: 'sharing', label: '공유' },
  { value: 'system', label: '시스템' },
] as const

/** 감사 기록의 조건과 쪽 이동을 API 연결 콜백으로 전달한다. */
export function AuditLog({
  organizationName,
  items,
  members,
  nextCursor,
  loading,
  error,
  onApplyFilters,
  onLoadMore,
}: {
  readonly organizationName: string
  readonly items: readonly AuditEventView[]
  readonly members: readonly MemberDto[]
  readonly nextCursor: string | null
  readonly loading: boolean
  readonly error?: string | null
  readonly onApplyFilters: (filters: AuditFilters) => void
  readonly onLoadMore: () => void
}) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [actionGroup, setActionGroup] = useState('')
  const [actorUserId, setActorUserId] = useState('')
  const [expanded, setExpanded] = useState<readonly string[]>([])
  const [copyStatus, setCopyStatus] = useState<string | null>(null)

  return (
    <div className={styles.page}>
      <header>
        <h1>감사 기록</h1>
        <p>{organizationName}</p>
      </header>
      <form
        className={styles.filters}
        onSubmit={(event) => {
          event.preventDefault()
          setExpanded([])
          onApplyFilters({ from, to, actionGroup, actorUserId })
        }}
      >
        <label>
          기간 시작일
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          종료일
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <label>
          동작 묶음
          <select value={actionGroup} onChange={(event) => setActionGroup(event.target.value)}>
            {ACTION_GROUPS.map((group) => (
              <option value={group.value} key={group.value}>
                {group.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          행위자
          <select value={actorUserId} onChange={(event) => setActorUserId(event.target.value)}>
            <option value="">전체</option>
            {members.map((member) => (
              <option value={member.user.id} key={member.user.id}>
                {userDisplayName(member.user)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={loading}>
          조건 적용
        </button>
      </form>
      {error !== null && error !== undefined ? <p role="alert">{error}</p> : null}
      {items.length === 0 ? (
        <p>조건에 맞는 기록이 없다.</p>
      ) : (
        <PlatformTable label="감사 기록">
          <thead>
            <tr>
              <th scope="col">시각</th>
              <th scope="col">행위자</th>
              <th scope="col">동작</th>
              <th scope="col">대상</th>
              <th scope="col">변경 전 개정</th>
              <th scope="col">변경 후 개정</th>
              <th scope="col">사유</th>
              <th scope="col">요청 ID</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const longReason = (item.reason?.length ?? 0) > 90
              const isExpanded = expanded.includes(item.id)
              return (
                <tr key={item.id}>
                  <td>{formatLocalDateTime(item.occurredAt)}</td>
                  <td>
                    {item.actor.kind === 'user'
                      ? userDisplayName(item.actor.user)
                      : `시스템(${item.actor.source})`}
                  </td>
                  <td>{AUDIT_ACTION_LABELS[item.action]}</td>
                  <td>{item.target.label ?? `${item.target.type} ${item.target.id}`}</td>
                  <td>{item.beforeRevisionId ?? '없음'}</td>
                  <td>{item.afterRevisionId ?? '없음'}</td>
                  <td>
                    {item.reason === null ? (
                      '없음'
                    ) : (
                      <>
                        <span className={!isExpanded && longReason ? styles.clamp : undefined}>
                          {item.reason}
                        </span>
                        {longReason ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpanded(
                                isExpanded
                                  ? expanded.filter((id) => id !== item.id)
                                  : [...expanded, item.id],
                              )
                            }
                          >
                            {isExpanded ? '접기' : '전체 보기'}
                          </button>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td>
                    <code>{item.requestId}</code>
                    <button
                      type="button"
                      aria-label={`${item.requestId} 복사`}
                      onClick={() => {
                        void navigator.clipboard.writeText(item.requestId).then(
                          () => setCopyStatus('요청 ID를 복사했다.'),
                          () => setCopyStatus('요청 ID를 복사할 수 없다.'),
                        )
                      }}
                    >
                      복사
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </PlatformTable>
      )}
      {nextCursor !== null ? (
        <button type="button" disabled={loading} onClick={onLoadMore}>
          다음 50개 보기
        </button>
      ) : null}
      {copyStatus !== null ? <p role="status">{copyStatus}</p> : null}
    </div>
  )
}
