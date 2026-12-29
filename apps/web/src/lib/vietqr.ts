/** Bank BINs keyed by the SePay short name used in SEPAY_BANK_GATEWAY (https://vietqr.app/banks.json). */
const BANK_BINS: Record<string, string> = {
  abbank: '970425',
  acb: '970416',
  agribank: '970405',
  bacabank: '970409',
  bidv: '970418',
  eximbank: '970431',
  hdbank: '970437',
  kienlongbank: '970452',
  lienvietpostbank: '970449',
  mbbank: '970422',
  msb: '970426',
  ocb: '970448',
  publicbank: '970439',
  sacombank: '970403',
  seabank: '970440',
  shinhanbank: '970424',
  techcombank: '970407',
  tpbank: '970423',
  vib: '970441',
  vietcapitalbank: '970454',
  vietcombank: '970436',
  vietinbank: '970415',
  vpbank: '970432',
}

/** EMVCo field: two-digit id, two-digit length, value. */
const field = (id: string, value: string): string =>
  `${id}${String(value.length).padStart(2, '0')}${value}`

/** CRC-16/CCITT-FALSE, the checksum EMVCo puts in field 63. */
export function crc16(text: string): string {
  let crc = 0xffff
  for (const char of text) {
    crc ^= char.charCodeAt(0) << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/**
 * VietQR transfer to a bank account with the amount and content filled in, readable by banking apps.
 * Null when the bank is not in the table: a QR without the right BIN cannot be paid.
 */
export function vietQrPayload(
  account: { gateway: string; accountNumber: string },
  amount: number,
  content: string,
): string | null {
  const bin = BANK_BINS[account.gateway.trim().toLowerCase()]
  if (!bin) return null
  const beneficiary = field('00', bin) + field('01', account.accountNumber)
  const body =
    field('00', '01') +
    field('01', '12') + // one-time code: the amount is part of it
    field('38', field('00', 'A000000727') + field('01', beneficiary) + field('02', 'QRIBFTTA')) +
    field('53', '704') +
    field('54', String(amount)) +
    field('58', 'VN') +
    field('62', field('08', content)) +
    '6304'
  return body + crc16(body)
}
