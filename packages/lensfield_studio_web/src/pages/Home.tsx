import { Link } from 'react-router'

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-16 sm:py-24">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-[0.2em] text-teal-700 uppercase">
          Lensfield Studio
        </p>
        <h1 className="mt-5 text-4xl leading-tight font-semibold tracking-tight text-slate-900 sm:text-5xl">
          看清市场，
          <br />
          从容思考。
        </h1>
        <p className="mt-5 max-w-lg text-base leading-7 text-slate-500">
          一个专注于行情观察与交易研究的工作空间。打开图表，开始探索市场。
        </p>
        <Link
          to="/charts"
          className="mt-8 inline-flex items-center gap-3 rounded-lg bg-slate-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          打开图表 <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div className="mt-20 border-t border-slate-200 pt-8 sm:mt-28">
        <p className="text-xs font-semibold tracking-[0.14em] text-slate-400 uppercase">工作空间</p>
        <Link
          to="/charts"
          className="group mt-4 flex max-w-md items-center justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-teal-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          <span>
            <span className="block text-sm font-semibold text-slate-900">行情图表</span>
            <span className="mt-1 block text-sm text-slate-500">查看和分析市场走势</span>
          </span>
          <span aria-hidden="true" className="text-lg text-slate-400 group-hover:text-teal-700">
            ↗
          </span>
        </Link>
      </div>
    </main>
  )
}
