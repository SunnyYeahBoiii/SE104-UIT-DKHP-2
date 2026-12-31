'use client'

import type {
  ButtonHTMLAttributes,
  ComponentProps,
  InputHTMLAttributes,
  MouseEvent,
  ReactNode,
} from 'react'
import { CircleAlert, Eye, EyeOff, TriangleAlert, X } from 'lucide-react'
import { createContext, useLayoutEffect, useRef, useState } from 'react'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link'
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  loading?: boolean
}

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800',
  secondary:
    'bg-surface text-brand-700 border border-brand-200 hover:bg-brand-50 dark:text-brand-300 dark:border-line dark:hover:bg-brand-950',
  ghost: 'bg-transparent text-ink hover:bg-neutral-100 dark:hover:bg-brand-950',
  danger: 'bg-danger-600 text-white hover:bg-danger-700',
  link: 'bg-transparent p-0 text-brand-700 underline hover:text-brand-800 dark:text-brand-300',
}

/** Button look for links, so an `<a>` next to a `<Button>` has the same height and shape. */
export const buttonClass = (variant: ButtonVariant = 'primary') =>
  `action inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_STYLES[variant]}`

/** Select and date controls: 16px text on mobile so iOS does not zoom in on focus. */
export const fieldClass =
  'h-11 w-full min-w-0 rounded-sm border border-neutral-200 bg-surface px-3 text-base text-ink disabled:opacity-60 md:text-sm dark:border-line'

export const tabListClass = 'flex gap-1 overflow-x-auto border-b border-line'

export const tabClass = (active: boolean) =>
  `min-h-11 shrink-0 border-b-2 px-3 text-sm whitespace-nowrap ${active ? 'border-brand-500 font-semibold text-brand-700 dark:text-brand-300' : 'border-transparent text-muted hover:text-ink'}`

export const chipClass = (active: boolean) =>
  `chip min-h-11 min-w-11 shrink-0 rounded-sm border px-3 text-sm font-medium whitespace-nowrap ${active ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-200' : 'border-line bg-surface text-muted hover:text-ink'}`

/** Links inside table cells: compact on desktop, a 44px target on touch tiers. */
export const cellLinkClass =
  'inline-flex items-center font-medium whitespace-nowrap text-brand-700 underline underline-offset-2 max-lg:min-h-11'

export function Button({
  variant = 'primary',
  loading,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      aria-busy={loading}
      disabled={disabled || loading}
      className={`${buttonClass(variant)} ${className}`}
    >
      {loading ? (
        <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : null}
      {children}
    </button>
  )
}

export function Input({ className = '', ...rest }: ComponentProps<'input'>) {
  return (
    <input
      {...rest}
      className={`h-12 w-full rounded-sm border border-neutral-200 bg-surface px-3 text-base text-ink placeholder:text-neutral-400 focus:border-brand-500 ${className}`}
    />
  )
}

export function PasswordInput({ ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <Input {...props} type={visible ? 'text' : 'password'} className="pr-12" />
      <button
        type="button"
        aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        onClick={() => setVisible((value) => !value)}
        className="absolute top-0 right-0 flex h-12 w-12 items-center justify-center text-muted hover:text-brand-700"
      >
        {visible ? <EyeOff size={20} /> : <Eye size={20} />}
      </button>
    </div>
  )
}

export function Card({
  children,
  className = '',
  flush = false,
}: {
  children: ReactNode
  className?: string
  /** No inner padding, for tables and lists that run edge to edge. */
  flush?: boolean
}) {
  return (
    <div
      className={`panel rounded-md border border-line bg-surface shadow-sm ${flush ? 'overflow-hidden' : 'p-4 md:p-5 xl:p-6'} ${className}`}
    >
      {children}
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block rounded-md ${className}`} />
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start md:justify-between md:gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-ink md:text-3xl">{title}</h1>
        {description ? <div className="mt-1 text-sm text-muted">{description}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

/** Two figures per row on mobile, then as many equal columns as the tier can hold. */
export function StatGrid({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <section
      aria-label={label}
      className="stat-grid grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] md:max-lg:has-[>:nth-child(4):last-child]:grid-cols-2 lg:gap-4 max-md:[&>:last-child:nth-child(odd)]:col-span-2"
    >
      {children}
    </section>
  )
}

export function StatCard({
  label,
  value,
  detail,
  testId,
}: {
  label: string
  value: ReactNode
  detail?: ReactNode
  testId?: string
}) {
  return (
    <div
      data-testid={testId}
      className="metric rounded-md border border-line bg-surface p-3 shadow-sm md:p-4 xl:p-5"
    >
      <p className="text-xs font-medium text-muted md:text-sm">{label}</p>
      <p className="mt-1 text-[clamp(1rem,4.8vw,1.25rem)] font-semibold whitespace-nowrap text-ink tabular-nums md:text-xl xl:text-2xl">
        {value}
      </p>
      {detail ? <p className="mt-1 text-xs text-muted">{detail}</p> : null}
    </div>
  )
}

/**
 * Native modal dialog: focus trap, Escape and an inert page come from the browser.
 * `center` is a bottom sheet on mobile and a centred dialog from tablet up; `right` is full screen
 * on mobile and a side drawer from tablet up. Escape and a click on the grey backdrop both call
 * `onClose`; without it (a request is running, for example) the dialog cannot be dismissed.
 */
export function Modal({
  label,
  title,
  onClose,
  placement = 'center',
  wide = false,
  role = 'dialog',
  testId,
  closeTestId,
  footer,
  children,
}: {
  label: string
  title?: ReactNode
  onClose?: () => void
  placement?: 'center' | 'right'
  wide?: boolean
  role?: 'dialog' | 'alertdialog'
  testId?: string
  closeTestId?: string
  footer?: ReactNode
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)

  /** The backdrop belongs to the dialog element, so only the pointer position tells them apart. */
  const onBackdrop = (event: MouseEvent) => {
    if (event.target !== ref.current) return false
    const box = ref.current.getBoundingClientRect()
    return (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    )
  }

  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    window.dispatchEvent(new Event('dkhp:modal'))
    return () => {
      dialog?.close()
      window.dispatchEvent(new Event('dkhp:modal'))
    }
  }, [])

  const shape =
    role === 'alertdialog' && placement === 'center'
      ? 'sheet m-auto max-h-[88dvh] max-w-[min(92vw,30rem)] rounded-lg'
      : placement === 'right'
        ? `drawer max-w-none my-0 mr-0 ml-auto h-dvh ${wide ? 'md:w-[min(56rem,92vw)]' : 'md:w-[min(36rem,85vw)]'} md:border-l md:border-line`
        : `sheet max-w-none mx-0 mt-auto mb-0 max-h-[92dvh] rounded-t-lg md:m-auto md:max-h-[86dvh] md:rounded-lg ${wide ? 'md:max-w-3xl' : 'md:max-w-lg'}`

  return (
    <dialog
      ref={ref}
      role={role}
      aria-modal="true"
      aria-label={label}
      data-testid={testId}
      onPointerDown={(event) => {
        // A text selection dragged out of the dialog also ends on the backdrop: check both ends.
        pressedBackdrop.current = onBackdrop(event)
      }}
      onClick={(event) => {
        if (pressedBackdrop.current && onBackdrop(event)) onClose?.()
        pressedBackdrop.current = false
      }}
      onCancel={(event) => {
        if (event.target !== ref.current) return
        event.preventDefault()
        onClose?.()
      }}
      onClose={(event) => {
        // The browser may force-close on a repeated Escape; keep React state and the dialog in step.
        if (event.target !== ref.current || ref.current.open) return
        if (onClose) onClose()
        else ref.current.showModal()
      }}
      className={`w-full flex-col overflow-hidden bg-surface p-0 text-ink shadow-lg backdrop:bg-neutral-950/50 open:flex ${placement === 'right' ? 'max-h-none' : ''} ${shape}`}
    >
      {title ? (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-2 pr-2 pl-4 md:pl-6">
          <h2 className="min-w-0 text-base font-semibold wrap-break-word md:text-lg">{title}</h2>
          {onClose ? (
            <button
              type="button"
              aria-label="Đóng"
              data-testid={closeTestId}
              onClick={onClose}
              className="flex size-11 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-brand-50 hover:text-ink dark:hover:bg-brand-950"
            >
              <X size={20} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-6">{children}</div>
      {footer ? (
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-md:*:flex-1 md:px-6">
          {footer}
        </div>
      ) : null}
    </dialog>
  )
}

/** Short message that needs an answer: what happened, why, and what to do next. */
export function AlertDialog({
  title,
  tone = 'danger',
  onClose,
  footer,
  children,
}: {
  title: string
  tone?: 'danger' | 'warning'
  onClose?: () => void
  footer: ReactNode
  children: ReactNode
}) {
  const Icon = tone === 'danger' ? CircleAlert : TriangleAlert
  return (
    <Modal role="alertdialog" label={title} onClose={onClose} footer={footer}>
      <div className="flex items-start gap-3 md:gap-4">
        <span
          aria-hidden="true"
          className={`flex size-10 shrink-0 items-center justify-center rounded-full ${tone === 'danger' ? 'bg-danger-50 text-danger-700' : 'bg-warning-50 text-warning-700'}`}
        >
          <Icon size={22} />
        </span>
        <div className="min-w-0 flex-1 pt-1.5">
          <h2 className="text-lg leading-snug font-semibold wrap-break-word text-ink">{title}</h2>
          <div className="mt-2 text-sm leading-relaxed wrap-anywhere whitespace-pre-line text-muted">
            {children}
          </div>
        </div>
      </div>
    </Modal>
  )
}

/** Asks before a change that is hard to undo. The safe choice comes first and gets the focus. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  busy,
  tone = 'danger',
  onConfirm,
  onCancel,
}: {
  title: string
  message: ReactNode
  confirmLabel: string
  busy: boolean
  tone?: 'primary' | 'danger'
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <AlertDialog
      title={title}
      tone={tone === 'danger' ? 'danger' : 'warning'}
      onClose={busy ? undefined : onCancel}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            Huỷ
          </Button>
          <Button type="button" variant={tone} loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {message}
    </AlertDialog>
  )
}

/** Name of the surrounding `Field`, for controls whose accessible name is not read from a label. */
export const FieldLabelContext = createContext<string | undefined>(undefined)

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="block space-y-2">
      <span className="block text-sm font-medium text-ink">{label}</span>
      <FieldLabelContext value={label}>{children}</FieldLabelContext>
      {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
    </label>
  )
}

export function Banner({
  tone = 'info',
  children,
  action,
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger'
  children: ReactNode
  action?: ReactNode
}) {
  const styles = {
    info: 'border-brand-200 bg-brand-50 text-brand-900 dark:bg-brand-950 dark:text-brand-100',
    success: 'border-success-600/30 bg-success-50 text-success-700',
    warning: 'border-warning-600/30 bg-warning-50 text-warning-700',
    danger: 'border-danger-600/30 bg-danger-50 text-danger-700',
  }[tone]
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-sm border px-3 py-2.5 text-sm md:px-4 md:py-3 ${styles}`}
    >
      <span className="min-w-0">{children}</span>
      {action}
    </div>
  )
}

/** A page or section that could not load: always offers a way forward (ADR-0032). */
export function LoadError({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <Banner
      tone="danger"
      action={
        <Button
          type="button"
          variant="secondary"
          onClick={onRetry ?? (() => window.location.reload())}
        >
          Thử lại
        </Button>
      }
    >
      {children}
    </Banner>
  )
}

export function OrbitBackdrop() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 600 600"
      className="pointer-events-none absolute -top-40 -right-32 size-[600px] text-brand-100 dark:text-brand-950"
    >
      <circle cx="300" cy="300" r="240" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="540" cy="300" r="10" fill="currentColor" />
      <circle cx="300" cy="300" r="140" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}
