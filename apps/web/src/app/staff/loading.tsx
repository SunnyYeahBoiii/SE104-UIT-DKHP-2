'use client'

import { usePathname } from 'next/navigation'

import { StaffRouteSkeleton } from '@/components/skeletons/staff'

/** One fallback for every staff route: the path decides which page outline to draw. */
export default function StaffLoading() {
  return <StaffRouteSkeleton pathname={usePathname()} />
}
