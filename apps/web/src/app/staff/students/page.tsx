import { Suspense } from 'react'

import { StaffRouteSkeleton } from '@/components/skeletons/staff'
import { StudentList } from '@/components/students/student-list'

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { q = '' } = await searchParams
  return (
    <Suspense fallback={<StaffRouteSkeleton pathname="/staff/students" />}>
      <StudentList initialQuery={q} />
    </Suspense>
  )
}
