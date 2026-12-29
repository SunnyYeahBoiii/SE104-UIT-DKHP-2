import { Suspense } from 'react'

import { ScheduleSkeleton } from '@/components/skeletons/student'
import { StudentSchedule } from '@/components/student/student-schedule'

export default function SchedulePage() {
  return (
    <Suspense fallback={<ScheduleSkeleton />}>
      <StudentSchedule />
    </Suspense>
  )
}
