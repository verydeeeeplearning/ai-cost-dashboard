'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useEffect, useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import {
  EnterpriseReviewShareApiClient,
  type EnterpriseReviewShareView,
} from '@/infrastructure/api-client/enterprise-review-share-api-client'
import {
  ScreenAction,
  ScreenLink,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import {
  localSyntheticToken,
  useServerCommand,
  useServerInitialLoad,
} from './server-workspace-session'
import styles from '@/presentation/enterprise/review-output.module.css'

const api = new EnterpriseReviewShareApiClient({ getToken: localSyntheticToken })
function shareHref(scope: EnterpriseScope, shareId: string) {
  return `/enterprise/synthetic-server/review-share?${new URLSearchParams({ organizationId: scope.organizationId, dataMode: scope.dataMode, shareId })}`
}
function storedKeys(name: string) {
  const prior = sessionStorage.getItem(name)
  if (prior) return JSON.parse(prior) as { logicalCommandId: string; httpKey: string }
  const keys = { logicalCommandId: crypto.randomUUID(), httpKey: crypto.randomUUID() }
  sessionStorage.setItem(name, JSON.stringify(keys))
  return keys
}
/** ID만 기억한다. 공유 상태와 파일은 현재 인증으로 다시 읽는다. */
export function ServerReviewSharePanel({
  scope,
  receipt,
  initialShareId,
}: {
  readonly scope: EnterpriseScope
  readonly receipt?: EnterpriseReviewExportReceipt
  readonly initialShareId?: string
}) {
  const [view, setView] = useState<EnterpriseReviewShareView | null>(null)
  const [shareId, setShareId] = useState(initialShareId ?? '')
  const [dialog, setDialog] = useState<'create' | 'revoke' | null>(null)
  const [downloaded, setDownloaded] = useState('')
  const command = useServerCommand(() => {
    setView(null)
    setDownloaded('')
  })
  const ref = `enterprise-review-share:${scope.organizationId}:${scope.dataMode}:${receipt?.id ?? initialShareId}`
  const currentId = () => shareId || sessionStorage.getItem(ref) || ''
  const load = async (signal: AbortSignal) => {
    const id = currentId()
    if (!id) return
    const next = await api.read(scope, id, signal)
    signal.throwIfAborted()
    setShareId(id)
    setView(next)
  }
  useServerInitialLoad(load, command.run)
  const create = () =>
    void command.run(async (signal) => {
      if (!receipt) return
      const keys = storedKeys(`${ref}:create`)
      const next = await api.create(
        scope,
        {
          logicalCommandId: keys.logicalCommandId,
          exportId: receipt.id,
          expectedContentHash: receipt.contentHash,
        },
        keys.httpKey,
        signal,
      )
      signal.throwIfAborted()
      sessionStorage.setItem(ref, next.id)
      setShareId(next.id)
      setView(await api.read(scope, next.id, signal))
      setDownloaded('')
    })
  const revoke = () =>
    void command.run(async (signal) => {
      const id = currentId()
      if (!id) return
      const keys = storedKeys(`${ref}:revoke:${id}`)
      const next = await api.revoke(scope, id, keys.logicalCommandId, keys.httpKey, signal)
      signal.throwIfAborted()
      setShareId(id)
      setView({ share: next, receipt: null })
      sessionStorage.removeItem(`${ref}:create`)
      setDownloaded('')
    })
  const download = () =>
    void command.run(async (signal) => {
      const next = await api.read(scope, currentId(), signal)
      const file = await api.download(scope, next, signal)
      signal.throwIfAborted()
      setView(next)
      const url = URL.createObjectURL(new Blob([file.bytes], { type: file.mimeType }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.fileName
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setDownloaded(`${file.fileName} · SHA-256 ${file.contentHash}`)
    })
  return (
    <ScreenPanel title="현재 인증으로 조회하는 공유 참조">
      <div className={styles.content}>
        <ScreenNotice title="현재 조직 자격과 자료 권리 필요">
          이 링크는 접근 권한을 부여하지 않습니다. 작성자가 취소하면 공유 링크의 원본 다운로드가
          중단됩니다. 저장 출력과 고정 실행은 유지됩니다.
        </ScreenNotice>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <div className={styles.controls}>
          {receipt && (
            <ScreenAction
              unavailable={command.busy}
              unavailableReason={'요청을 처리하고 있습니다.'}
              onClick={() => setDialog('create')}
            >
              공유 참조 만들기
            </ScreenAction>
          )}
          <ScreenAction
            unavailable={command.busy || !shareId}
            unavailableReason={
              command.busy ? '요청을 처리하고 있습니다.' : '고정 공유 참조를 먼저 조회하세요.'
            }
            onClick={() => void command.run(load)}
          >
            공유 상태 다시 조회
          </ScreenAction>
          <ScreenAction
            unavailable={command.busy || !view?.receipt || !!view.share.revokedAt}
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : !view?.receipt
                  ? '저장 출력의 고정 receipt를 먼저 조회하세요.'
                  : '취소한 공유 참조입니다. 현재 공유 상태를 확인하세요.'
            }
            onClick={download}
          >
            공유 원본 다운로드
          </ScreenAction>
          <ScreenAction
            unavailable={command.busy || !shareId || !!view?.share.revokedAt}
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : !shareId
                  ? '고정 공유 참조를 먼저 조회하세요.'
                  : '취소한 공유 참조입니다. 현재 공유 상태를 확인하세요.'
            }
            onClick={() => setDialog('revoke')}
          >
            공유 참조 취소
          </ScreenAction>
          {command.error && (
            <ScreenAction
              unavailable={command.busy}
              unavailableReason={'요청을 처리하고 있습니다.'}
              onClick={command.retry}
            >
              같은 공유 요청 다시 시도
            </ScreenAction>
          )}
        </div>
        {command.busy && <p role="status">공유의 현재 권한·상태 확인 중</p>}
        {shareId && <ScreenLink href={shareHref(scope, shareId)}>공유 조회 링크</ScreenLink>}
        {view && (
          <div className={styles.report} data-testid="review-share-state">
            <p role="status">
              {view.share.revokedAt
                ? '공유 참조가 취소되었습니다.'
                : '현재 인증으로 조회할 수 있는 공유 참조입니다.'}
            </p>
            <dl>
              <dt>참조</dt>
              <dd>{view.share.id}</dd>
              <dt>저장 출력</dt>
              <dd>{view.share.exportId}</dd>
            </dl>
            {view.receipt && (
              <dl data-testid="share-file-metadata">
                <dt>고정 실행</dt>
                <dd>{view.receipt.fixed.runId}</dd>
                <dt>파일 SHA-256</dt>
                <dd>{view.receipt.contentHash}</dd>
                <dt>저장 출력 범위</dt>
                <dd>{view.receipt.outputPolicy.projection}</dd>
              </dl>
            )}
          </div>
        )}
        {downloaded && (
          <p role="status" data-testid="share-download-verified">
            {downloaded}
          </p>
        )}
        <ScreenDialog
          open={dialog !== null}
          title={dialog === 'create' ? '공유 참조 생성 확인' : '공유 참조 취소 확인'}
          onCancel={() => setDialog(null)}
        >
          <p>
            {dialog === 'create'
              ? '현재 권한으로 저장 출력의 조회 링크를 만듭니다. 새 접근 권한이나 외부 발송은 만들지 않습니다.'
              : '작성자의 공유 참조를 취소합니다. 저장 출력과 고정 실행은 계속 보존됩니다.'}
          </p>
          <ScreenAction onClick={() => setDialog(null)}>공유 변경 돌아가기</ScreenAction>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => {
              const action = dialog
              setDialog(null)
              if (action === 'create') create()
              else revoke()
            }}
          >
            {dialog === 'create' ? '공유 생성 확인' : '공유 취소 확인'}
          </ScreenAction>
        </ScreenDialog>
      </div>
    </ScreenPanel>
  )
}
export function ServerReviewShareClient() {
  const [target, setTarget] = useState<{ scope: EnterpriseScope; shareId: string } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      void (async () => {
        if (!(await localSyntheticToken())) {
          if (active) setError('전용 localhost 합성 서버가 필요합니다.')
          return
        }
        const q = new URL(window.location.href).searchParams
        const organizationId = q.get('organizationId'),
          shareId = q.get('shareId')
        if (!organizationId || !shareId || q.get('dataMode') !== 'demo') {
          if (active) setError('공유 참조 경로가 유효하지 않습니다.')
          return
        }
        if (active) setTarget({ scope: { organizationId, dataMode: 'demo' }, shareId })
      })()
    })
    return () => {
      active = false
    }
  }, [])
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {target && (
        <ServerReviewSharePanel
          key={target.shareId}
          scope={target.scope}
          initialShareId={target.shareId}
        />
      )}
    </>
  )
}
