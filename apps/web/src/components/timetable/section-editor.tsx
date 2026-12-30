'use client'

import { useState } from 'react'

import { SectionForm } from '@/components/timetable/section-form'
import { ConfirmDialog } from '@/components/ui'
import { api } from '@/lib/auth'
import {
  isTemporaryError,
  notifyApiError,
  notifySuccess,
  refreshAfterWrite,
} from '@/lib/notifications'
import {
  draftFromSection,
  emptyDraft,
  type EditorResponse,
  type EditorSection,
  type SectionDraft,
} from '@/lib/timetable'

type Props = {
  editor: EditorResponse
  /** The class to edit; null adds a new one. */
  section: EditorSection | null
  onClose: () => void
  /** Reloads the page behind the drawer after a class was saved or closed. */
  onChanged: () => Promise<unknown>
}

/**
 * QĐ11.6–11.10 / LHP-01–02: the class drawer with its save and close actions, shared by the
 * timetable and the registration monitor. Mount it only while it is open.
 */
export function SectionEditor({ editor, section, onClose, onChanged }: Props) {
  const { term, sections } = editor
  const originalCode = section?.code ?? ''
  const [draft, setDraft] = useState<SectionDraft>(() =>
    section ? draftFromSection(section) : emptyDraft(editor.options),
  )
  // Another code in the drawer means another class: "Thêm nhóm" reuses the drawer to add one.
  const [editingId, setEditingId] = useState(section?.id ?? null)
  const [saving, setSaving] = useState(false)
  const [closeConfirm, setCloseConfirm] = useState(false)
  const [error, setError] = useState('')
  const isNew = editingId === null

  const changeDraft = (next: SectionDraft) => {
    setDraft(next)
    if (next.code !== originalCode) setEditingId(null)
  }

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      await api(`/timetable/${term.code}/sections${isNew ? '' : `/${editingId}`}`, {
        method: isNew ? 'POST' : 'PATCH',
        body: JSON.stringify(draft),
      })
      onClose()
      notifySuccess(`${isNew ? 'Đã thêm' : 'Đã lưu'} lớp ${draft.code}.`)
      await refreshAfterWrite(onChanged)
    } catch (cause) {
      setError(
        notifyApiError(
          cause,
          () => void save(),
          `Chưa ${isNew ? 'thêm' : 'lưu'} được lớp ${draft.code}`,
          true,
        ),
      )
    } finally {
      setSaving(false)
    }
  }

  const close = async () => {
    if (isNew) return
    setSaving(true)
    setError('')
    try {
      const { students } = await api<{ closed: string[]; students: number }>(
        `/timetable/${term.code}/sections/${editingId}/close`,
        { method: 'POST' },
      )
      onClose()
      notifySuccess(
        students > 0
          ? `Đã đóng lớp ${originalCode} và xoá lớp khỏi danh sách đăng ký của ${students} sinh viên.`
          : `Đã đóng lớp ${originalCode}.`,
      )
      await refreshAfterWrite(onChanged)
    } catch (cause) {
      notifyApiError(cause, () => void close(), `Chưa đóng được lớp ${originalCode}`)
      if (!isTemporaryError(cause)) setCloseConfirm(false)
    } finally {
      setSaving(false)
    }
  }

  // Closing an LT class closes its practice groups; closing one group closes only that group.
  const closingGroups = sections.filter((row) => !row.closedAt && row.parentCode === originalCode)
  const enrolled = [...(section ? [section] : []), ...closingGroups].filter(
    (row) => row.enrolledCount > 0,
  )
  const closeMessage = [
    `Đóng lớp ${originalCode} ở học kỳ ${term.code}? Sinh viên sẽ không đăng ký được lớp này nữa.`,
    closingGroups.length
      ? `Các nhóm thực hành cũng bị đóng: ${closingGroups.map((row) => row.code).join(', ')}.`
      : '',
    enrolled.length
      ? `Lớp sẽ bị xoá khỏi danh sách đăng ký học phần của các sinh viên đang đăng ký: ${enrolled.map((row) => `${row.code} (${row.enrolledCount})`).join(', ')}.`
      : 'Chưa có sinh viên nào đăng ký.',
    enrolled.length && section?.parentCode
      ? `Các sinh viên này cũng mất lớp lý thuyết ${section.parentCode}, vì phải đăng ký lý thuyết cùng thực hành.`
      : '',
    'Không thể hoàn tác.',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <SectionForm
        title={isNew ? 'Thêm lớp học phần' : `Sửa lớp ${draft.code}`}
        draft={draft}
        options={editor.options}
        sections={sections}
        termStart={term.startDate}
        canEdit={term.canEdit}
        lockReason={term.reason}
        warnings={
          sections
            .find((row) => row.code === draft.code)
            ?.meetings.flatMap((meeting) => meeting.warnings) ?? []
        }
        busy={saving}
        error={error}
        onClose={onClose}
        onChange={changeDraft}
        onSave={() => void save()}
        onCloseSection={!isNew && term.canClose ? () => setCloseConfirm(true) : undefined}
      />
      {closeConfirm ? (
        <ConfirmDialog
          title="Đóng lớp học phần"
          message={closeMessage}
          confirmLabel="Đóng lớp"
          busy={saving}
          onConfirm={() => void close()}
          onCancel={() => setCloseConfirm(false)}
        />
      ) : null}
    </>
  )
}
