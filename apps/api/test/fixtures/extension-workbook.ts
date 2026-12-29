import ExcelJS from 'exceljs'

export async function workbook(...codes: (string | number)[]) {
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('Danh sách')
  sheet.addRow(['STT', 'MSSV'])
  codes.forEach((code, i) => sheet.addRow([i + 1, code]))
  return { originalname: 'test.xlsx', buffer: Buffer.from(await book.xlsx.writeBuffer()) }
}
