import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculatePivotTolerance } from '../src/components/chart-workspace/chart/indicators/segment/segment.ts'

test('pivot tolerance uses exactly 80 bodies and sample standard deviation', () => {
  const bodies = [999, ...Array(79).fill(0), 15]
  assert.equal(calculatePivotTolerance(bodies, 78), null)
  assert.ok(Math.abs(calculatePivotTolerance(bodies, 80) - Math.sqrt(225 / 80)) < 1e-12)
  assert.equal(calculatePivotTolerance(Array(80).fill(3), 79), 0)
})
