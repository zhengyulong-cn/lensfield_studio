import assert from 'node:assert/strict'
import { test } from 'node:test'
import { firstWatchlistSymbol } from '../src/components/chart-workspace/watchlists.ts'

test('initial chart symbol comes from the first nonempty watchlist', () => {
  assert.equal(firstWatchlistSymbol([]), '')
  assert.equal(firstWatchlistSymbol([{ id: 1, name: 'empty', symbols: [] }]), '')
  assert.equal(
    firstWatchlistSymbol([
      { id: 1, name: 'empty', symbols: [] },
      { id: 2, name: 'chosen', symbols: ['FG705', 'jm2701'] },
    ]),
    'FG705',
  )
})
