import { expect, it } from 'bun:test'
import { quote } from './credit-pricing'
import { bestPolicy, policyIn } from './priority-groups'

it('HS-02: applies the largest percentage, and the oldest group when percentages are equal', () => {
  const groups = [
    { id: 3, discountRate: 60, name: 'C' },
    { id: 1, discountRate: 30, name: 'A' },
    { id: 2, discountRate: 60, name: 'B' },
  ]
  expect(bestPolicy(groups)).toEqual({ rate: 60, name: 'B' })
  expect(bestPolicy([...groups].reverse())).toEqual({ rate: 60, name: 'B' })
  expect(bestPolicy([{ id: 4, discountRate: 0, name: 'D' }])).toBeNull()
  expect(bestPolicy([])).toBeNull()
})
it('HS-02/ADR-0038: a group that the table of the term does not have gives no discount', () => {
  const table = new Map([[1, { id: 1, discountRate: 30, name: 'A' }]])
  expect(policyIn(table, [1, 2])).toEqual({ rate: 30, name: 'A' })
  expect(policyIn(table, [2])).toBeNull()
})
it('rounds the discount down once on the combined LT/TH charge', () => {
  const lines = [
    { course: { type: 'THEORY' }, credits: 3 },
    { course: { type: 'PRACTICE' }, credits: 1 },
  ]
  expect(quote(lines, { theoryCreditRate: 27001n, practiceCreditRate: 37001n }, 33)).toMatchObject({
    gross: 118004n,
    discount: 38941n,
    net: 79063n,
  })
})
