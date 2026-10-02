'use client'
import { useRef, useState } from 'react'
import Link from 'next/link'
import type {
  PublicLinkDto,
  IssuedPublicLinkDto,
  OrganizationPublicLinkDto,
} from '@/application/platform/dtos/sharing'
import { SideDrawer } from '../side-drawer'
import { ConfirmDialog } from './confirm-dialog'
import { PlatformTable } from './platform-table'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { userDisplayName } from '@/presentation/view-models/user-label'
import { platformScreenError } from '@/presentation/platform/platform-error'
import styles from './platform-projects.module.css'

export function PublicLinksPanel({
  links,
  canIssue,
  canRevoke,
  onIssue,
  onRevoke,
  scope = 'revision',
}: {
  readonly links: readonly (PublicLinkDto | OrganizationPublicLinkDto)[]
  readonly canIssue: boolean
  readonly canRevoke: boolean
  readonly scope?: 'revision' | 'organization'
  readonly onIssue?: (idempotencyKey: string) => Promise<IssuedPublicLinkDto>
  readonly onRevoke: (id: string) => Promise<void>
}) {
  const [open, setOpen] = useState(false),
    [revoke, setRevoke] = useState<PublicLinkDto | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  return (
    <section className={styles.panel}>
      <h2>공개 링크</h2>
      {scope === 'revision' ? (
        canIssue ? (
          <button
            type="button"
            onClick={() => {
              setOpen(true)
              setError(null)
            }}
          >
            공개 링크 발급
          </button>
        ) : (
          <p>링크를 발급하려면, 편집자 역할이 필요하다.</p>
        )
      ) : (
        <p>조직의 링크를 확인하고, 필요한 링크를 폐기한다. 링크는 개정 이력에서 발급한다.</p>
      )}
      <p>주소는 발급할 때만 표시한다. 주소를 분실하면, 새 링크를 발급한다.</p>
      {error ? <p role="alert">{error}</p> : null}
      {links.length ? (
        <PlatformTable label="공개 링크">
          <thead>
            <tr>
              {['대상 개정', '발급자와 시각', '상태', '폐기자와 시각', '동작'].map((label) => (
                <th scope="col" key={label}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {links.map((link) => {
              const named = 'project' in link ? (link as OrganizationPublicLinkDto) : null
              return (
                <tr key={link.id}>
                  <th scope="row">
                    {named ? (
                      <Link
                        href={`/projects/${named.project.id}/scenarios/${named.scenario.id}?revision=${link.revisionId}`}
                      >
                        {named.project.name} · {named.scenario.name} · 개정 {named.revisionNumber}
                      </Link>
                    ) : (
                      '선택한 개정본'
                    )}
                  </th>
                  <td>
                    {userDisplayName(link.createdBy)}
                    <br />
                    {formatLocalDateTime(link.createdAt)}
                  </td>
                  <td>{link.revokedAt ? '폐기' : '유효'}</td>
                  <td>
                    {link.revokedAt
                      ? `${userDisplayName(link.revokedBy!)} · ${formatLocalDateTime(link.revokedAt)}`
                      : '없음'}
                  </td>
                  <td>
                    {canRevoke && !link.revokedAt ? (
                      <button type="button" disabled={pending} onClick={() => setRevoke(link)}>
                        폐기
                      </button>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </PlatformTable>
      ) : (
        <p>공개 링크가 없다.</p>
      )}
      {open && onIssue ? <IssueDialog onIssue={onIssue} onClose={() => setOpen(false)} /> : null}
      {revoke ? (
        <ConfirmDialog
          title="공개 링크 폐기"
          message="폐기한 링크는 다음 요청부터 열 수 없다. 개정본과 계산 결과는 유지한다."
          confirmLabel="폐기"
          pending={pending}
          onCancel={() => setRevoke(null)}
          onConfirm={() => {
            setPending(true)
            setError(null)
            void onRevoke(revoke.id)
              .then(
                () => setRevoke(null),
                (cause: unknown) => setError(platformScreenError(cause).message),
              )
              .finally(() => setPending(false))
          }}
        />
      ) : null}
    </section>
  )
}
function IssueDialog({
  onIssue,
  onClose,
}: {
  readonly onIssue: (key: string) => Promise<IssuedPublicLinkDto>
  readonly onClose: () => void
}) {
  const [acknowledged, setAcknowledged] = useState(false),
    [issued, setIssued] = useState<IssuedPublicLinkDto | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null),
    [copied, setCopied] = useState(false)
  const key = useRef<string | null>(null)
  return (
    <SideDrawer
      title="공개 링크 발급"
      onClose={() => {
        if (!pending) onClose()
      }}
    >
      <div className={styles.form}>
        <p>
          링크를 아는 사람은 로그인 없이 시나리오 이름, 저장한 입력과 계산 결과를 볼 수 있다. 입력
          이름·메모는 자동으로 익명화하지 않는다. 내부 검토는 접근 권한을 확인하는 고정 실행 링크로
          전달한다.
        </p>
        {!issued ? (
          <>
            <label>
              <span>
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                />
                공개 범위를 확인했다
              </span>
            </label>
            <button
              type="button"
              disabled={!acknowledged || pending}
              onClick={() => {
                key.current ??= crypto.randomUUID()
                setPending(true)
                setError(null)
                void onIssue(key.current)
                  .then(setIssued, (cause: unknown) => setError(platformScreenError(cause).message))
                  .finally(() => setPending(false))
              }}
            >
              발급하기
            </button>
          </>
        ) : issued.url ? (
          <>
            <label>
              공개 링크 주소
              <input readOnly value={issued.url} />
            </label>
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(issued.url!).then(
                  () => setCopied(true),
                  () => setError('주소를 복사하지 못했다.'),
                )
              }
            >
              주소 복사
            </button>
            <p role="status">
              {copied ? '주소를 복사했다.' : '창을 닫으면, 이 주소를 다시 표시하지 않는다.'}
            </p>
          </>
        ) : (
          <p>주소는 다시 표시할 수 없다. 창을 닫은 뒤 새 링크를 발급한다.</p>
        )}
        {error ? <p role="alert">{error}</p> : null}
      </div>
    </SideDrawer>
  )
}
