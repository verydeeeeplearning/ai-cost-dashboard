'use client'

import { useState } from 'react'
import type { MeDto, OrganizationSummary } from '@/application/platform/dtos/me'
import type { InvitationDto } from '@/application/platform/dtos/organizations'
import { COPY, ORGANIZATION_ROLE_LABELS } from '@/presentation/copy'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { PlatformTable } from './platform-table'
import { userDisplayName } from '@/presentation/view-models/user-label'
import styles from './account-screen.module.css'

export interface AccountScreenProps {
  readonly me: MeDto
  readonly invitations: readonly InvitationDto[]
  readonly currentOrganizationId: string | null
  readonly lastAdminOrganizationIds: readonly string[]
  readonly onSelectOrganization: (organizationId: string) => void
  readonly onAcceptInvitation: (invitationId: string) => Promise<OrganizationSummary>
  readonly onDeclineInvitation: (invitationId: string) => Promise<void>
  readonly onLeaveOrganization: (organizationId: string) => Promise<void>
  readonly onOpenClerkProfile: () => void
  readonly onSignOut: () => void
}

/** 소속 조직과 초대, 계정 정보를 두 열로 표시한다. 업무 요청은 App 계층의 콜백에 맡긴다. */
export function AccountScreen(props: AccountScreenProps) {
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [accepted, setAccepted] = useState<OrganizationSummary | null>(null)
  const [leaving, setLeaving] = useState<OrganizationSummary | null>(null)
  const copy = COPY.account

  async function accept(invitationId: string) {
    setActionError(null)
    setPendingId(invitationId)
    try {
      setAccepted(await props.onAcceptInvitation(invitationId))
    } catch (error) {
      setActionError({ id: invitationId, message: platformScreenError(error).message })
    } finally {
      setPendingId(null)
    }
  }

  async function decline(invitationId: string) {
    setActionError(null)
    setPendingId(invitationId)
    try {
      await props.onDeclineInvitation(invitationId)
    } catch (error) {
      setActionError({ id: invitationId, message: platformScreenError(error).message })
    } finally {
      setPendingId(null)
    }
  }

  async function leave(organizationId: string) {
    setActionError(null)
    setPendingId(organizationId)
    try {
      await props.onLeaveOrganization(organizationId)
      setLeaving(null)
    } catch (error) {
      setActionError({ id: organizationId, message: platformScreenError(error).message })
    } finally {
      setPendingId(null)
    }
  }

  return (
    <div className={styles.page}>
      <h1>{copy.title}</h1>
      <div className={styles.columns}>
        <div className={styles.primary}>
          <section className={styles.card} aria-label={copy.organizations}>
            <h2>{copy.organizations}</h2>
            <PlatformTable label={copy.organizations}>
              <thead>
                <tr>
                  <th scope="col">조직</th>
                  <th scope="col">종류</th>
                  <th scope="col">내 역할</th>
                  <th scope="col">가입 시각</th>
                  <th scope="col">현재 조직</th>
                  <th scope="col">동작</th>
                </tr>
              </thead>
              <tbody>
                {props.me.organizations.map((organization) => {
                  const lastAdmin = props.lastAdminOrganizationIds.includes(organization.id)
                  return (
                    <tr key={organization.id}>
                      <th scope="row">{organization.name}</th>
                      <td>{organization.kind === 'personal' ? '개인' : '팀'}</td>
                      <td>{roleNames(organization.roles)}</td>
                      <td>{formatLocalDateTime(organization.joinedAt)}</td>
                      <td>
                        <input
                          type="radio"
                          name="current-organization"
                          aria-label={`${organization.name}을 현재 조직으로 선택`}
                          checked={props.currentOrganizationId === organization.id}
                          onChange={() => props.onSelectOrganization(organization.id)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          disabled={lastAdmin || pendingId === organization.id}
                          onClick={() => setLeaving(organization)}
                        >
                          탈퇴
                        </button>
                        {lastAdmin ? <small>{copy.lastAdminHint}</small> : null}
                        {actionError?.id === organization.id ? (
                          <p role="alert" className={styles.error}>
                            {actionError.message}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </PlatformTable>
          </section>

          <section className={styles.card} aria-label={copy.invitations}>
            <h2>{copy.invitations}</h2>
            {props.invitations.length === 0 ? (
              <p>{copy.noInvitations}</p>
            ) : (
              <PlatformTable label={copy.invitations}>
                <thead>
                  <tr>
                    <th scope="col">조직</th>
                    <th scope="col">역할</th>
                    <th scope="col">초대한 사람</th>
                    <th scope="col">만료 시각</th>
                    <th scope="col">동작</th>
                  </tr>
                </thead>
                <tbody>
                  {props.invitations.map((invitation) => (
                    <tr key={invitation.id} data-invitation-id={invitation.id}>
                      <th scope="row">{invitation.organization.name}</th>
                      <td>{roleNames(invitation.roles)}</td>
                      <td>{userDisplayName(invitation.invitedBy)}</td>
                      <td>{formatLocalDateTime(invitation.expiresAt)}</td>
                      <td>
                        <button
                          type="button"
                          disabled={pendingId === invitation.id}
                          onClick={() => void accept(invitation.id)}
                        >
                          수락
                        </button>
                        <button
                          type="button"
                          disabled={pendingId === invitation.id}
                          onClick={() => void decline(invitation.id)}
                        >
                          거절
                        </button>
                        {actionError?.id === invitation.id ? (
                          <p role="alert" className={styles.error}>
                            {actionError.message}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PlatformTable>
            )}
            <p className={styles.hint}>{copy.invitationEmailHint}</p>
          </section>
        </div>

        <aside className={styles.card} aria-label={copy.profile}>
          <h2>{copy.profile}</h2>
          <dl className={styles.profile}>
            <dt>이름</dt>
            <dd>{props.me.user?.displayName ?? '등록한 이름 없음'}</dd>
            <dt>이메일</dt>
            <dd>{props.me.user?.email ?? '확인된 이메일 없음'}</dd>
          </dl>
          <div className={styles.profileActions}>
            <button type="button" onClick={props.onOpenClerkProfile}>
              Clerk 계정 관리 열기
            </button>
            <button type="button" onClick={props.onSignOut}>
              로그아웃
            </button>
          </div>
          <h3>계정 삭제 안내</h3>
          <p>{copy.deletionNotice}</p>
        </aside>
      </div>

      {accepted !== null ? (
        <div className={styles.dialogBackdrop}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="현재 조직 선택"
            className={styles.dialog}
          >
            <p>{accepted.name}을 현재 조직으로 선택할까요?</p>
            <button
              type="button"
              onClick={() => {
                props.onSelectOrganization(accepted.id)
                setAccepted(null)
              }}
            >
              선택
            </button>
            <button type="button" onClick={() => setAccepted(null)}>
              나중에 선택
            </button>
          </div>
        </div>
      ) : null}

      {leaving !== null ? (
        <div className={styles.dialogBackdrop}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="조직 탈퇴 확인"
            className={styles.dialog}
          >
            <p>{leaving.name}에서 탈퇴할까요?</p>
            <button
              type="button"
              onClick={() => void leave(leaving.id)}
              disabled={pendingId !== null}
            >
              탈퇴 확인
            </button>
            <button type="button" onClick={() => setLeaving(null)}>
              취소
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function roleNames(roles: readonly OrganizationSummary['roles'][number][]): string {
  return roles.map((role) => ORGANIZATION_ROLE_LABELS[role]).join(', ')
}
