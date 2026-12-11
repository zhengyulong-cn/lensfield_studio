import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculatePivotTolerance } from '../src/components/lwc-chart/indicators/segment.ts'

test('pivot tolerance uses exactly 150 bodies and sample standard deviation', () => {
  const bodies = [999, ...Array(149).fill(0), 15]
  assert.equal(calculatePivotTolerance(bodies, 148), null)
  assert.ok(Math.abs(calculatePivotTolerance(bodies, 150) - Math.sqrt(1.5)) < 1e-12)
  assert.equal(calculatePivotTolerance(Array(150).fill(3), 149), 0)
})
