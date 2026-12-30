import { expect, it } from 'bun:test'
import { bestPolicy, quote } from './credit-pricing'

it('uses the largest discount and priority only as a tie-breaker', () => {
  const groups = [
    { priority: 1, discountRate: 50, name: 'A' },
    { priority: 2, discountRate: 30, name: 'B' },
    { priority: 2, discountRate: 60, name: 'C' },
  ]
  expect(bestPolicy(groups)).toEqual({ rate: 60, name: 'C' })
  expect(bestPolicy([])).toBeNull()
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
