import { Link, NavLink, Outlet } from 'react-router'
import UserMenu from '../features/auth/UserMenu'
import AlertNotifications from '../features/alerts/AlertNotifications'

const navigation = [
  { to: '/', label: '首页', end: true },
  { to: '/charts', label: '图表', end: false },
  { to: '/opening-lots', label: '开仓手数', end: false },
  { to: '/trade-records', label: '交易记录', end: false },
  { to: '/review-journal', label: '复盘日志', end: false },
  { to: '/data', label: '数据管理', end: false },
]

export default function Layout() {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="flex h-12 gap-2 px-2 sm:gap-4 sm:pr-4">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-700"
            aria-label="透镜工作台首页"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-sm font-semibold text-white">
              L
            </span>
            <span className="hidden text-sm font-semibold tracking-tight sm:inline">
              透镜工作台
            </span>
          </Link>
          <nav
            aria-label="主导航"
            className="flex h-full min-w-0 items-center gap-2 overflow-x-auto whitespace-nowrap sm:gap-6 [scrollbar-width:none]"
          >
            {navigation.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex h-full items-center border-b-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-teal-700 ${isActive ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-500 hover:text-slate-900'}`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <UserMenu />
        </div>
      </header>
      <Outlet />
      <AlertNotifications />
    </div>
  )
}
