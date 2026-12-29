import { HttpException } from '@nestjs/common'
import ExcelJS from 'exceljs'

export type ExtensionFile = { originalname: string; buffer: Buffer }
export type RowError = { row: number; message: string }

export function invalidRows(errors: RowError[]): never {
  throw new HttpException(
    {
      code: 'INVALID_EXTENSION_FILE',
      message: 'Tệp bị từ chối. Danh sách hiện tại được giữ nguyên.',
      errors,
    },
    400,
  )
}

export async function readExtensionFile(file?: ExtensionFile) {
  if (!file?.originalname.toLowerCase().endsWith('.xlsx') || !file.buffer.length)
    invalidRows([{ row: 0, message: 'Chọn một tệp Excel .xlsx có dữ liệu.' }])
  const book = new ExcelJS.Workbook()
  try {
    await book.xlsx.load(file.buffer as never)
  } catch {
    invalidRows([{ row: 0, message: 'Không đọc được tệp Excel.' }])
  }
  const sheet = book.worksheets[0]
  if (!sheet || book.worksheets.length !== 1)
    invalidRows([{ row: 0, message: 'Tệp phải có đúng một trang tính.' }])
  if (sheet.rowCount > 10001)
    invalidRows([{ row: 0, message: 'Tệp vượt quá 10.000 dòng dữ liệu.' }])
  const headers: number[] = []
  sheet.getRow(1).eachCell((cell, index) => {
    if (typeof cell.value === 'string' && cell.value.trim().toUpperCase() === 'MSSV')
      headers.push(index)
  })
  const col = headers[0]
  if (!col || headers.length !== 1)
    invalidRows([{ row: 1, message: 'Dòng đầu phải có đúng một cột MSSV.' }])
  const rows = new Map<string, number>()
  const errors: RowError[] = []
  sheet.eachRow((line, row) => {
    if (row === 1) return
    const value = line.getCell(col).value
    const code = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
    if (!/^\d{8}$/.test(code))
      errors.push({ row, message: 'MSSV phải gồm 8 chữ số, không dùng công thức.' })
    else if (rows.has(code))
      errors.push({ row, message: `MSSV ${code} bị trùng với dòng ${rows.get(code)}.` })
    else rows.set(code, row)
  })
  if (!rows.size && !errors.length) invalidRows([{ row: 0, message: 'Danh sách sinh viên trống.' }])
  return { rows, errors }
}
