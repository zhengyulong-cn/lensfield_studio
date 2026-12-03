import { useState } from 'react'
import ChartPane from './ChartPane'
import ContractSearchDialog from './ContractSearchDialog'
import Sidebar from './Sidebar'
import type { Contract } from './Sidebar'
import Toolbar from './Toolbar'

const initialContracts: Contract[] = [
  { symbol: 'DCE.jm2701', name: '焦煤2701' },
  { symbol: 'CZCE.SA701', name: '纯碱2701' },
]

export default function ChartWorkspace() {
  const [symbol, setSymbol] = useState('DCE.jm2701')
  const [contracts, setContracts] = useState(initialContracts)
  const [period, setPeriod] = useState(300)
  const [watchlistOpen, setWatchlistOpen] = useState(true)
  const [searchOpen, setSearchOpen] = useState(false)

  function addSymbol(value: string) {
    setContracts((current) =>
      current.some((item) => item.symbol === value)
        ? current
        : [...current, { symbol: value, name: value }],
    )
    setSymbol(value)
  }

  function toggleWatchlist() {
    setWatchlistOpen((value) => !value)
  }

  return (
    <div className="flex-1 flex flex-col bg-[#f5f6f9] text-slate-700">
      <Toolbar period={period} onPeriodChange={setPeriod} onSearch={() => setSearchOpen(true)} />
      <div className="relative flex min-h-0 flex-1">
        <ChartPane symbol={symbol} interval={period} />
        <Sidebar
          contracts={contracts}
          symbol={symbol}
          open={watchlistOpen}
          onToggle={toggleWatchlist}
          onSelect={setSymbol}
        />
      </div>
      <ContractSearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={addSymbol}
        contracts={contracts}
        symbol={symbol}
      />
    </div>
  )
}
