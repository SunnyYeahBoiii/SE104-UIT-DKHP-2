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
        <div className="mb-8 flex flex-col items-center gap-3 text-center md:mb-0 md:items-start md:gap-5 md:text-left">
          {/* eslint-disable-next-line @next/next/no-img-element -- static local brand asset */}
          <img
            src="/uit-logo.svg"
            alt="Trường Đại học Công nghệ Thông tin"
            width={72}
            height={72}
          />
          <div>
            <h1 className="text-2xl font-bold text-brand-900 md:text-3xl lg:text-4xl">{title}</h1>
            {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
          </div>
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  )
}
