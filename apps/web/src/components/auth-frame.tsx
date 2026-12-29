import type { ReactNode } from 'react'

import { OrbitBackdrop } from './ui'

export function AuthFrame({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-page px-4 py-10">
      <OrbitBackdrop />
      <div className="relative grid w-full max-w-md md:max-w-3xl md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-center md:gap-10 lg:max-w-4xl lg:gap-16">
        <div className="mb-8 flex items-center justify-center gap-4 md:mb-0 md:justify-start lg:-ml-8 lg:gap-5 xl:-ml-32">
          {/* eslint-disable-next-line @next/next/no-img-element -- static local brand asset */}
          <img
            src="/uit-logo.svg"
            alt="Trường Đại học Công nghệ Thông tin"
            width={136}
            height={110}
            className="h-auto w-24 shrink-0 md:w-28 lg:w-34"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-brand-900 md:text-3xl lg:text-4xl">{title}</h1>
            {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
          </div>
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  )
}
