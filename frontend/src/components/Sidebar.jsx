import { NavLink } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: 'dashboard', end: true },
  { to: '/connection', label: 'Connection', icon: 'cable' },
  { to: '/assets', label: 'Asset Catalog', icon: 'table_chart' },
  { to: '/lineage', label: 'Data Lineage', icon: 'account_tree' },
  { to: '/simulator', label: 'Impact Simulator', icon: 'bolt' },
  { to: '/reports', label: 'Reports & History', icon: 'description' },
];

export default function Sidebar({ health, healthLoading, isOpen, onClose }) {
  const isConnected = !healthLoading && health?.status === 'connected';
  const targetDbName = health?.databases?.target?.database || health?.database || 'Unavailable';

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed left-0 top-0 h-full w-[260px] bg-white border-r border-slate-200 z-50 flex flex-col justify-between shadow-[1px_0_4px_rgba(0,0,0,0.02)] transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col">
          {/* Brand Header */}
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/20">
                <span className="material-symbols-outlined text-white text-[19px]">
                  hub
                </span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-slate-900 font-semibold text-[15px] leading-tight truncate tracking-tight">
                  DataTrace AI
                </span>
                <span className="text-[11px] font-mono text-slate-400 font-medium tracking-wide uppercase truncate">
                  Postgres Intelligence
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden text-slate-400 hover:text-slate-700 p-1 rounded-md"
              aria-label="Close navigation menu"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {/* Section Heading */}
          <div className="px-5 pt-5 pb-2">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider font-mono">
              Navigation
            </span>
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1 px-3" aria-label="Primary">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) =>
                  isActive
                    ? 'flex items-center gap-3 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 font-medium text-sm transition-colors border border-blue-100'
                    : 'flex items-center gap-3 px-3 py-2 rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 text-sm font-medium transition-colors'
                }
              >
                <span className="material-symbols-outlined text-[19px] shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Target DB Status Card */}
        <div className="p-4 border-t border-slate-100">
          <div className="bg-slate-50 border border-slate-200/80 p-3 rounded-xl flex flex-col gap-1.5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider font-mono">
                Target Database
              </span>
              {healthLoading ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-200 text-slate-600 rounded-full text-[10px] font-mono font-medium">
                  CHECKING
                </span>
              ) : isConnected ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-[10px] font-mono font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  CONNECTED
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-full text-[10px] font-mono font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  OFFLINE
                </span>
              )}
            </div>

            <div className="text-xs font-mono font-semibold text-slate-800 truncate">
              {healthLoading ? 'Verifying pool...' : targetDbName}
            </div>

            <div className="flex items-center justify-between text-slate-500 text-[11px] font-mono pt-0.5">
              <span>PostgreSQL 16</span>
              <span className="text-slate-400 font-medium">{isConnected ? 'Read-Only' : 'Disconnected'}</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
