'use client'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import styles from './screens.module.css'
export function ScreenDialog({
  open,
  title,
  onCancel,
  children,
}: {
  readonly open: boolean
  readonly title: string
  readonly onCancel: () => void
  readonly children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!open) {
      if (dialog.open) {
        if (dialog.close) dialog.close()
        else dialog.removeAttribute('open')
      }
      return
    }
    const opener = document.activeElement
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal()
      else dialog.setAttribute('open', '')
    }
    return () => {
      if (dialog.open) {
        if (dialog.close) dialog.close()
        else dialog.removeAttribute('open')
      }
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [open])
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>
  )
}
