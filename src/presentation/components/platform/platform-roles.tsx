'use client'
import { useId, useState } from 'react'
import type {
  PlatformRoleQuery,
  PlatformRoleUserDto,
} from '@/application/platform/dtos/platform-roles'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { userDisplayName } from '@/presentation/view-models/user-label'
import { ConfirmDialog } from './confirm-dialog'
import { PlatformTable } from './platform-table'
import styles from './organization-settings.module.css'

export interface PlatformRolesProps {
  readonly isAdmin: boolean
  readonly onLookup: (query: PlatformRoleQuery) => Promise<readonly PlatformRoleUserDto[]>
  readonly onChange: (
    userId: string,
    grant: boolean,
    reason: string,
  ) => Promise<PlatformRoleUserDto>
}
/** 등록 사용자의 수동 가격 발행자 역할을 사유와 확인 뒤 변경한다. */
export function PlatformRoles({ isAdmin, onLookup, onChange }: PlatformRolesProps) {
  const queryId = useId()
  const reasonId = useId()
  const [query, setQuery] = useState('')
  const [reason, setReason] = useState('')
  const [users, setUsers] = useState<readonly PlatformRoleUserDto[] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [change, setChange] = useState<{ user: PlatformRoleUserDto; grant: boolean } | null>(null)

  async function lookup() {
    if (pending || !isAdmin || query.trim() === '') return
    setPending(true)
    setUsers(null)
    setError(null)
    setNotice(null)
    try {
      const value = query.trim()
      setUsers(await onLookup(value.includes('@') ? { email: value } : { userId: value }))
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }
  async function confirm() {
    if (change === null || pending || !isAdmin || reason.trim() === '') return
    setPending(true)
    setError(null)
    setNotice(null)
    try {
      const updated = await onChange(change.user.user.id, change.grant, reason.trim())
      setUsers(
        (current) =>
          current?.map((user) => (user.user.id === updated.user.id ? updated : user)) ?? null,
      )
      setNotice(change.grant ? '가격 발행자 역할을 부여했다.' : '가격 발행자 역할을 회수했다.')
      setReason('')
    } catch (cause) {
      setUsers(null)
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
      setChange(null)
    }
  }
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>플랫폼 역할 관리</h1>
        <p>대시보드에 등록한 사용자의 가격 발행자 역할을 관리한다.</p>
      </header>
      {!isAdmin ? (
        <p className={styles.noAccess}>플랫폼 관리자 권한이 필요하다.</p>
      ) : (
        <section className={styles.panel} aria-labelledby="platform-roles-search">
          <h2 id="platform-roles-search">등록 사용자 조회</h2>
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault()
              void lookup()
            }}
          >
            <label htmlFor={queryId}>사용자 ID 또는 이메일</label>
            <input
              id={queryId}
              value={query}
              maxLength={254}
              required
              autoComplete="off"
              disabled={pending}
              onChange={(event) => setQuery(event.target.value)}
            />
            <small>대시보드에 로그인한 사용자의 ID 또는 이메일 전체 주소를 입력한다.</small>
            <button type="submit" disabled={pending || query.trim() === ''}>
              조회
            </button>
          </form>
          {pending ? <p role="status">요청을 처리하는 중이다.</p> : null}
          {error !== null ? <p role="alert">{error}</p> : null}
          {notice !== null ? <p role="status">{notice}</p> : null}
          {users?.length === 0 ? (
            <p>등록된 사용자가 없다. 사용자 ID와 이메일 주소를 확인한다.</p>
          ) : null}
          {users !== null && users.length > 0 ? (
            <>
              <div className={styles.form}>
                <label htmlFor={reasonId}>역할 변경 사유</label>
                <input
                  id={reasonId}
                  value={reason}
                  maxLength={500}
                  disabled={pending}
                  onChange={(event) => setReason(event.target.value)}
                />
                <small>가격 발행자 역할을 부여하거나 회수하는 사유를 입력한다.</small>
              </div>
              <PlatformTable label="플랫폼 역할">
                <thead>
                  <tr>
                    <th>사용자</th>
                    <th>이메일</th>
                    <th>사용자 ID</th>
                    <th>플랫폼 역할</th>
                    <th>변경</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => {
                    const publisher = user.roles.find((role) => role.role === 'price_publisher')
                    return (
                      <tr key={user.user.id}>
                        <td>{userDisplayName(user.user)}</td>
                        <td>{user.user.email ?? '-'}</td>
                        <td>
                          <code>{user.user.id}</code>
                        </td>
                        <td>
                          {user.roles.length === 0
                            ? '없음'
                            : user.roles.map((role) => (
                                <div key={role.role}>
                                  {role.role === 'platform_admin' ? '플랫폼 관리자' : '가격 발행자'}
                                </div>
                              ))}
                        </td>
                        <td>
                          {publisher?.source === 'environment' ? (
                            '설정에서 관리'
                          ) : (
                            <button
                              type="button"
                              disabled={pending || reason.trim() === ''}
                              onClick={() => setChange({ user, grant: publisher === undefined })}
                            >
                              {publisher === undefined ? '가격 발행자 부여' : '가격 발행자 회수'}
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </PlatformTable>
            </>
          ) : null}
        </section>
      )}
      {isAdmin && change !== null ? (
        <ConfirmDialog
          title={change.grant ? '가격 발행자 부여' : '가격 발행자 회수'}
          message={`${change.user.user.email ?? change.user.user.id} 사용자의 가격 발행자 역할을 ${change.grant ? '부여한다' : '회수한다'}. 사유: ${reason.trim()}`}
          confirmLabel={change.grant ? '부여' : '회수'}
          pending={pending}
          onConfirm={() => void confirm()}
          onCancel={() => setChange(null)}
        />
      ) : null}
    </div>
  )
}
