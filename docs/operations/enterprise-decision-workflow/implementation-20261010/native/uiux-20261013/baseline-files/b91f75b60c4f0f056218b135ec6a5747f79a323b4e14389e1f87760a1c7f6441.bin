'use client'

import { useRef, useState, type ReactNode } from 'react'
import type { OrganizationSummary } from '@/application/platform/dtos/me'
import type { InvitationDto } from '@/application/platform/dtos/organizations'
import type { CalculationFailureDto } from '@/application/platform/dtos/calculations'
import { CalculationFailures } from './calculation-failures'
import type { MemberDto } from '@/application/platform/use-cases/organizations/list-members'
import { SideDrawer } from '@/presentation/components/side-drawer'
import {
  COPY,
  ORGANIZATION_ROLE_DESCRIPTIONS,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_ROLE_ORDER,
} from '@/presentation/copy'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { userDisplayName } from '@/presentation/view-models/user-label'
import { ConfirmDialog } from './confirm-dialog'
import { PlatformTable } from './platform-table'
import styles from './organization-settings.module.css'

type Tab =
  'members' | 'invitations' | 'links' | 'exchangeRates' | 'billing' | 'failures' | 'information'
type OrganizationRole = OrganizationSummary['roles'][number]
const TABS: readonly { readonly id: Tab; readonly label: string }[] = [
  { id: 'members', label: COPY.organizationSettings.members },
  { id: 'invitations', label: COPY.organizationSettings.invitations },
  { id: 'links', label: '공개 링크' },
  { id: 'failures', label: '계산 실패' },
  { id: 'information', label: COPY.organizationSettings.information },
]

export interface OrganizationSettingsProps {
  readonly organization: OrganizationSummary
  readonly members: readonly MemberDto[]
  readonly invitations: readonly InvitationDto[]
  readonly calculationFailures?: readonly CalculationFailureDto[]
  readonly publicLinks?: ReactNode
  /** 환율 탭의 내용이다(2C 6-4). 없으면 환율 탭을 표시하지 않는다. */
  readonly exchangeRates?: ReactNode
  /** 실적 자료 탭의 내용이다(2C 7-9). 없으면 실적 자료 탭을 표시하지 않는다. */
  readonly billing?: ReactNode
  readonly onChangeRoles: (userId: string, roles: readonly OrganizationRole[]) => Promise<void>
  readonly onRemoveMember: (userId: string) => Promise<void>
  readonly onInvite: (email: string, roles: readonly OrganizationRole[]) => Promise<void>
  readonly onRevokeInvitation: (invitationId: string) => Promise<void>
  readonly onRename: (name: string) => Promise<void>
  readonly onCopyServiceUrl: () => Promise<void>
}

/** 현재 조직의 구성원, 초대, 조직 정보를 권한과 탭 상태에 따라 표시한다. */
export function OrganizationSettings(props: OrganizationSettingsProps) {
  // 권한이 있는 조직 탭만 공개 링크 뒤에 추가한다.
  const extraTabs = [
    ...(props.exchangeRates === undefined
      ? []
      : [{ id: 'exchangeRates' as const, label: COPY.organizationSettings.exchangeRates.tab }]),
    ...(props.billing === undefined ? [] : [{ id: 'billing' as const, label: '실적 자료' }]),
  ]
  const tabs = TABS.flatMap((item) => (item.id === 'links' ? [item, ...extraTabs] : [item]))
  const [tab, setTab] = useState<Tab>('members')
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const [editing, setEditing] = useState<MemberDto | null>(null)
  const [roles, setRoles] = useState<OrganizationRole[]>([])
  const [removing, setRemoving] = useState<MemberDto | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRoles, setInviteRoles] = useState<OrganizationRole[]>([])
  const [name, setName] = useState(props.organization.name)
  const [validation, setValidation] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const copy = COPY.organizationSettings
  const admins = props.members.filter((member) => member.roles.includes('admin'))
  const lastAdmin = (member: MemberDto) => member.roles.includes('admin') && admins.length < 2

  function chooseTab(next: Tab, index: number) {
    setTab(next)
    setError(null)
    tabRefs.current[index]?.focus()
  }

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = tabs.length - 1
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index + last) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (next === null) return
    event.preventDefault()
    chooseTab(tabs[next]!.id, next)
  }

  async function changeRoles() {
    if (editing === null || roles.length === 0 || (lastAdmin(editing) && !roles.includes('admin')))
      return
    setPending(true)
    setError(null)
    try {
      await props.onChangeRoles(editing.user.id, roles)
      setEditing(null)
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }

  async function removeMember() {
    if (removing === null) return
    setPending(true)
    setError(null)
    try {
      await props.onRemoveMember(removing.user.id)
      setRemoving(null)
    } catch (cause) {
      setError(platformScreenError(cause).message)
      setRemoving(null)
    } finally {
      setPending(false)
    }
  }

  async function invite() {
    const email = inviteEmail.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setValidation(copy.invalidEmail)
      return
    }
    if (inviteRoles.length === 0) {
      setValidation(copy.missingRole)
      return
    }
    setValidation(null)
    setPending(true)
    try {
      await props.onInvite(email, inviteRoles)
      setInviteEmail('')
      setInviteRoles([])
      setNotice('초대를 만들었다.')
    } catch (cause) {
      setValidation(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }

  async function rename() {
    setPending(true)
    setError(null)
    try {
      await props.onRename(name)
      setNotice('조직 이름을 바꿨다.')
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>{copy.title}</h1>
        <p>
          {props.organization.name} · {props.organization.kind === 'personal' ? '개인' : '팀'} ·
          구성원 {props.organization.memberCount}명
        </p>
      </header>
      {!props.organization.roles.includes('admin') ? (
        <p className={styles.noAccess}>{copy.noAccess(roleNames(props.organization.roles))}</p>
      ) : (
        <>
          <div role="tablist" aria-label={copy.title} className={styles.tabs}>
            {tabs.map((item, index) => (
              <button
                key={item.id}
                ref={(element) => {
                  tabRefs.current[index] = element
                }}
                id={`organization-tab-${item.id}`}
                role="tab"
                type="button"
                aria-controls={`organization-panel-${item.id}`}
                aria-selected={tab === item.id}
                tabIndex={tab === item.id ? 0 : -1}
                onClick={() => chooseTab(item.id, index)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <section
            id={`organization-panel-${tab}`}
            role="tabpanel"
            aria-labelledby={`organization-tab-${tab}`}
            className={styles.panel}
          >
            {tab === 'members' ? (
              <>
                <h2>{copy.members}</h2>
                <PlatformTable label={copy.members}>
                  <thead>
                    <tr>
                      <th scope="col">이름</th>
                      <th scope="col">이메일</th>
                      <th scope="col">역할</th>
                      <th scope="col">가입 시각</th>
                      <th scope="col">동작</th>
                    </tr>
                  </thead>
                  <tbody>
                    {props.members.map((member) => (
                      <tr key={member.user.id}>
                        <th scope="row">
                          {userDisplayName(member.user)} {member.isSelf ? '(나)' : null}
                        </th>
                        <td>{member.user.email ?? '이메일 없음'}</td>
                        <td>{roleNames(member.roles)}</td>
                        <td>{formatLocalDateTime(member.joinedAt)}</td>
                        <td>
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(member)
                              setRoles([...member.roles])
                              setError(null)
                            }}
                          >
                            역할 변경
                          </button>
                          <button
                            type="button"
                            disabled={lastAdmin(member)}
                            onClick={() => setRemoving(member)}
                          >
                            제거
                          </button>
                          {lastAdmin(member) ? <small>{copy.lastAdminHint}</small> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </PlatformTable>
              </>
            ) : tab === 'invitations' ? (
              <>
                <h2>{copy.invitations}</h2>
                <form
                  className={styles.form}
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault()
                    void invite()
                  }}
                >
                  <label htmlFor="invitation-email">이메일</label>
                  <input
                    id="invitation-email"
                    type="email"
                    value={inviteEmail}
                    onChange={(event) => setInviteEmail(event.target.value)}
                  />
                  <RoleChoices selected={inviteRoles} onChange={setInviteRoles} />
                  {validation !== null ? <p role="alert">{validation}</p> : null}
                  <button type="submit" disabled={pending}>
                    초대 만들기
                  </button>
                </form>
                <p>{copy.invitationHint}</p>
                <button
                  type="button"
                  onClick={() => {
                    void props.onCopyServiceUrl().then(
                      () => setNotice('서비스 주소를 복사했다.'),
                      (cause: unknown) => setError(platformScreenError(cause).message),
                    )
                  }}
                >
                  서비스 주소 복사
                </button>
                {props.invitations.length === 0 ? (
                  <p>대기 중인 초대가 없다.</p>
                ) : (
                  <PlatformTable label="대기 중인 초대">
                    <thead>
                      <tr>
                        <th scope="col">이메일</th>
                        <th scope="col">역할</th>
                        <th scope="col">초대한 사람</th>
                        <th scope="col">만료 시각</th>
                        <th scope="col">상태</th>
                        <th scope="col">동작</th>
                      </tr>
                    </thead>
                    <tbody>
                      {props.invitations.map((invitation) => (
                        <tr key={invitation.id}>
                          <th scope="row">{invitation.email ?? '삭제된 이메일'}</th>
                          <td>{roleNames(invitation.roles)}</td>
                          <td>{userDisplayName(invitation.invitedBy)}</td>
                          <td>{formatLocalDateTime(invitation.expiresAt)}</td>
                          <td>{invitation.status === 'expired' ? '만료' : '대기 중'}</td>
                          <td>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => {
                                setPending(true)
                                void props.onRevokeInvitation(invitation.id).then(
                                  () => setPending(false),
                                  (cause: unknown) => {
                                    setError(platformScreenError(cause).message)
                                    setPending(false)
                                  },
                                )
                              }}
                            >
                              취소
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </PlatformTable>
                )}
              </>
            ) : tab === 'links' ? (
              (props.publicLinks ?? <p>공개 링크가 없다.</p>)
            ) : tab === 'exchangeRates' ? (
              props.exchangeRates
            ) : tab === 'billing' ? (
              props.billing
            ) : tab === 'failures' ? (
              <>
                <h2>계산 실패</h2>
                <CalculationFailures items={props.calculationFailures ?? []} />
              </>
            ) : (
              <>
                <h2>{copy.information}</h2>
                <dl className={styles.details}>
                  <dt>종류</dt>
                  <dd>{props.organization.kind === 'personal' ? '개인' : '팀'}</dd>
                  <dt>만든 시각</dt>
                  <dd>{formatLocalDateTime(props.organization.createdAt)}</dd>
                </dl>
                <form
                  className={styles.form}
                  onSubmit={(event) => {
                    event.preventDefault()
                    void rename()
                  }}
                >
                  <label htmlFor="organization-name">조직 이름</label>
                  <input
                    id="organization-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <button type="submit" disabled={pending}>
                    이름 변경
                  </button>
                </form>
              </>
            )}
          </section>
          {editing !== null ? (
            <SideDrawer title="역할 변경" onClose={() => setEditing(null)}>
              <div className={styles.drawerContent}>
                <p>{userDisplayName(editing.user)}의 역할을 선택한다.</p>
                <RoleChoices selected={roles} onChange={setRoles} />
                <PlatformTable label="역할별 권한 설명">
                  <thead>
                    <tr>
                      <th scope="col">역할</th>
                      <th scope="col">권한</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ORGANIZATION_ROLE_ORDER.map((role) => (
                      <tr key={role}>
                        <th scope="row">{ORGANIZATION_ROLE_LABELS[role]}</th>
                        <td>{ORGANIZATION_ROLE_DESCRIPTIONS[role]}</td>
                      </tr>
                    ))}
                  </tbody>
                </PlatformTable>
                {lastAdmin(editing) && !roles.includes('admin') ? (
                  <p role="alert">{copy.lastAdminHint}</p>
                ) : null}
                {error !== null ? <p role="alert">{error}</p> : null}
                <button
                  type="button"
                  disabled={
                    pending ||
                    roles.length === 0 ||
                    (lastAdmin(editing) && !roles.includes('admin'))
                  }
                  onClick={() => void changeRoles()}
                >
                  저장
                </button>
              </div>
            </SideDrawer>
          ) : null}
          {removing !== null ? (
            <ConfirmDialog
              title="구성원 제거"
              message={`${userDisplayName(removing.user)}을 조직에서 제거할까요?`}
              confirmLabel="제거 확인"
              pending={pending}
              onCancel={() => setRemoving(null)}
              onConfirm={() => void removeMember()}
            />
          ) : null}
          {error !== null && editing === null ? <p role="alert">{error}</p> : null}
          {notice !== null ? <p role="status">{notice}</p> : null}
        </>
      )}
    </div>
  )
}

function RoleChoices({
  selected,
  onChange,
}: {
  readonly selected: readonly OrganizationRole[]
  readonly onChange: (roles: OrganizationRole[]) => void
}) {
  return (
    <fieldset className={styles.roles}>
      <legend>역할</legend>
      {ORGANIZATION_ROLE_ORDER.map((role) => (
        <label key={role}>
          <input
            type="checkbox"
            checked={selected.includes(role)}
            onChange={(event) => {
              if (!event.target.checked) {
                onChange(selected.filter((item) => item !== role))
              } else if (role === 'admin') {
                onChange(['admin'])
              } else {
                onChange([...selected.filter((item) => item !== 'admin'), role])
              }
            }}
          />
          {ORGANIZATION_ROLE_LABELS[role]}
        </label>
      ))}
    </fieldset>
  )
}

function roleNames(roles: readonly OrganizationRole[]): string {
  return roles.map((role) => ORGANIZATION_ROLE_LABELS[role]).join(', ') || '없음'
}
