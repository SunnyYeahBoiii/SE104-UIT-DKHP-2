import { describe, expect, it } from 'bun:test'

import { crc16, vietQrPayload } from '../src/lib/vietqr'

const account = { gateway: 'MBBank', accountNumber: '1234567890' }

describe('VietQR payload (ADR-0011)', () => {
  it('uses CRC-16/CCITT-FALSE', () => {
    expect(crc16('123456789')).toBe('29B1')
  })

  it('TT-02/TT-03: matches the code that vietqr.app draws for the same transfer', () => {
    // Decoded from https://vietqr.app/img?acc=1234567890&bank=MBBank&amount=15000000&des=HP9999999920261
    expect(vietQrPayload(account, 15_000_000, 'HP9999999920261')).toBe(
      '00020101021238540010A00000072701240006970422011012345678900208QRIBFTTA' +
        '53037045408150000005802VN62190815HP99999999202616304A9A2',
    )
  })

  it('reads the SePay bank name without caring about case or outer spaces', () => {
    const expected = vietQrPayload(account, 1_000, 'HP9999999920261')
    expect(vietQrPayload({ ...account, gateway: ' mbbank ' }, 1_000, 'HP9999999920261')).toBe(
      expected,
    )
  })

  it('gives no payload for a bank it cannot address, instead of a code that will not scan', () => {
    expect(
      vietQrPayload({ ...account, gateway: 'Ngân hàng lạ' }, 1_000, 'HP9999999920261'),
    ).toBeNull()
  })
})
