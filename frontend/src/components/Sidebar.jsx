import { NavLink } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: 'dashboard', end: true },
  { to: '/connection', label: 'Connection', icon: 'cable' },
  { to: '/assets', label: 'Asset Catalog', icon: 'table_chart' },
  { to: '/lineage', label: 'Data Lineage', icon: 'account_tree' },
  { to: '/simulator', label: 'Impact Simulator', icon: 'bolt' },
  { to: '/reports', label: 'Reports', icon: 'description' },
];

export default function Sidebar({ health, healthLoading, isOpen, onClose }) {
  const isConnected = !healthLoading && health?.status === 'connected';
  const targetDbName = health?.databases?.target?.database || health?.database || 'Unavailable';

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-on-surface/40 z-40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed left-0 top-0 h-full w-[260px] bg-inverse-surface z-50 flex flex-col justify-between shadow-[0_1px_8px_rgba(0,0,0,0.08)] transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col">
          {/* Brand Header */}
          <div className="h-16 px-space-lg flex items-center justify-between bg-inverse-surface">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-on-primary text-[20px]">
                  hub
                </span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-headline-sm text-headline-sm text-inverse-on-surface leading-tight truncate">
                  DataTrace AI
                </span>
                <span className="font-code-sm text-code-sm text-outline-variant tracking-wider uppercase truncate">
                  Postgres Intelligence
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden text-inverse-on-surface/80 hover:text-inverse-on-surface p-1 rounded"
              aria-label="Close navigation menu"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {/* Section Heading */}
          <div className="px-space-md py-space-xs mt-space-xs">
            <span className="font-label-sm text-label-sm text-outline-variant uppercase px-space-sm tracking-wider">
              Architecture
            </span>
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-space-2xs px-space-md" aria-label="Primary">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) =>
                  isActive
                    ? 'flex items-center gap-space-sm px-space-sm py-space-xs transition-colors bg-primary text-on-primary font-label-md text-label-md rounded'
                    : 'flex items-center gap-space-sm px-space-sm py-space-xs rounded text-inverse-on-surface/80 hover:bg-inverse-on-surface/10 hover:text-inverse-on-surface transition-colors font-body-md text-body-md'
                }
              >
                <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Target DB Status Card */}
        <div className="p-space-md">
          <div className="bg-inverse-on-surface/5 p-space-sm rounded flex flex-col gap-space-xs shadow-[0_1px_3px_0_rgba(15,23,42,0.05)]">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm text-outline-variant uppercase tracking-wider">
                Target DB
              </span>
              {healthLoading ? (
                <span className="inline-flex items-center gap-space-2xs px-space-xs py-space-2xs bg-inverse-on-surface/10 text-outline-variant rounded font-code-sm text-code-sm font-semibold">
                  CHECKING
                </span>
              ) : isConnected ? (
                <span className="inline-flex items-center gap-space-2xs px-space-xs py-space-2xs bg-secondary-container/20 text-secondary-fixed rounded font-code-sm text-code-sm font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary-fixed animate-pulse" />
                  LIVE
                </span>
              ) : (
                <span className="inline-flex items-center gap-space-2xs px-space-xs py-space-2xs bg-error-container/20 text-error-container rounded font-code-sm text-code-sm font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-error" />
                  OFFLINE
                </span>
              )}
            </div>

            <div className="font-code-md text-code-md text-inverse-on-surface font-semibold truncate">
              {healthLoading ? 'Checking backend...' : targetDbName}
            </div>

            <div className="flex items-center justify-between text-outline-variant font-code-sm text-code-sm">
              <span className="truncate">PostgreSQL</span>
              <span>{isConnected ? 'Read-Only' : 'Disconnected'}</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
