'use client'

import { useState } from 'react'

import { Banner, Button, Field, Modal } from '@/components/ui'
import { ApiError, api } from '@/lib/auth'
import type { ClusterCancellation, UnderfilledCluster, UnderfilledResponse } from '@/lib/monitor'
import { notifySuccess } from '@/lib/notifications'
import { formatVn } from '@/lib/terms'

const TH = 'px-3 py-2 text-left text-xs font-semibold tracking-wide text-muted uppercase'
const TD = 'px-3 py-2 text-sm text-ink'

/** LHP-04: clusters below their minimum; each one is cancelled by hand, with a reason. */
export function UnderfilledClusters({
  data,
  onCancelled,
}: {
  data: UnderfilledResponse
  onCancelled: () => void
}) {
  const [target, setTarget] = useState<UnderfilledCluster | null>(null)

  return (
    <div role="tabpanel" className="space-y-4 pt-4">
      <div className="space-y-3 px-4 md:px-5">
        <p className="text-sm text-muted">
          Mỗi sinh viên chỉ tính một lần trong cả cụm LT–TH. Huỷ được đến{' '}
          {formatVn(data.window.closesAt)}, trước khi bắt đầu Điều chỉnh.
        </p>
        {data.withoutMinimum > 0 ? (
          <Banner tone="info">
            {data.withoutMinimum} cụm chưa đặt sĩ số tối thiểu nên không nằm trong danh sách này.
          </Banner>
        ) : null}
      </div>
      <div role="region" aria-label="Cụm lớp dưới sĩ số tối thiểu" className="overflow-x-auto">
        <table className="data-table w-full border-collapse md:min-w-[720px]">
          <thead className="bg-neutral-50">
            <tr>
              <th className={TH}>Cụm lớp</th>
              <th className={TH}>Môn</th>
              <th className={TH}>Sinh viên / Tối thiểu</th>
              <th className={TH}>Các lớp trong cụm</th>
              <th className={TH}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {data.clusters.map((cluster) => (
              <tr key={cluster.id} className="border-t border-line">
                <td data-cell="title" className={`${TD} font-mono`}>
                  {cluster.code}
                </td>
                <td data-label="Môn" className={TD}>
                  {cluster.courseCode} · {cluster.courseName}
                </td>
                <td data-label="Sinh viên / Tối thiểu" className={`${TD} tabular`}>
                  {cluster.students} / {cluster.minEnrollment}
                </td>
                <td data-label="Các lớp trong cụm" className={TD}>
                  <ClusterSections cluster={cluster} />
                </td>
                <td data-cell="actions" className={TD}>
                  <Button
                    variant="danger"
                    aria-label={`Huỷ cụm ${cluster.code}`}
                    onClick={() => setTarget(cluster)}
                  >
                    Huỷ cụm
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.clusters.length === 0 ? (
          <p className="p-4 text-sm text-muted">Không có cụm lớp nào dưới sĩ số tối thiểu.</p>
        ) : null}
      </div>
      {target ? (
        <CancelClusterDialog
          key={target.id}
          termCode={data.term.code}
          cluster={target}
          onClose={() => setTarget(null)}
          onCancelled={() => {
            setTarget(null)
            onCancelled()
          }}
        />
      ) : null}
    </div>
  )
}

function ClusterSections({ cluster }: { cluster: UnderfilledCluster }) {
  return (
    <ul className="space-y-0.5">
      {cluster.sections.map((section) => (
        <li key={section.id}>
          <span className="font-mono">{section.code}</span>{' '}
          <span className="tabular text-muted">
            {section.enrolledCount}/{section.capacity}
          </span>
        </li>
      ))}
    </ul>
  )
}

function CancelClusterDialog({
  termCode,
  cluster,
  onClose,
  onCancelled,
}: {
  termCode: string
  cluster: UnderfilledCluster
  onClose: () => void
  onCancelled: () => void
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await api<ClusterCancellation>(
        `/monitor/${termCode}/sections/${cluster.id}/cancel-cluster`,
        { method: 'POST', body: JSON.stringify({ reason: reason.trim() }) },
      )
      notifySuccess(
        `Đã huỷ cụm ${result.code}: ${result.sectionCodes.length} lớp, ${result.students} sinh viên.`,
      )
      onCancelled()
    } catch (cause) {
      setError((cause as ApiError).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      role="alertdialog"
      label={`Huỷ cụm lớp ${cluster.code}`}
      title={`Huỷ cụm lớp ${cluster.code}?`}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Giữ cụm lớp
          </Button>
          <Button
            variant="danger"
            onClick={() => void submit()}
            loading={busy}
            disabled={reason.trim() === ''}
          >
            Xác nhận huỷ cụm
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-ink">
        {error ? <Banner tone="danger">{error}</Banner> : null}
        <p>
          Cụm có {cluster.students} sinh viên, dưới mức tối thiểu {cluster.minEnrollment}. Tất cả
          lớp sau bị huỷ cùng lúc và không mở lại được:
        </p>
        <ClusterSections cluster={cluster} />
        <p>
          {cluster.students > 0
            ? `Dòng đăng ký của ${cluster.students} sinh viên bị huỷ, chỗ được trả lại và không tính học phí. Sinh viên thấy lý do trong phiếu và đăng ký lớp khác ở giai đoạn Điều chỉnh.`
            : 'Chưa có sinh viên nào đăng ký cụm này.'}
        </p>
        <Field label="Lý do huỷ (bắt buộc)">
          <textarea
            aria-label="Lý do huỷ"
            rows={3}
            maxLength={500}
            value={reason}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
            className="w-full rounded-sm border border-neutral-200 bg-surface p-3 text-base text-ink"
          />
        </Field>
      </div>
    </Modal>
  )
}
