export default function Navbar({
  pageTitle,
  health,
  healthLoading,
  onRefreshHealth,
  onOpenSidebar,
}) {
  const isConnected = !healthLoading && health?.status === 'connected';
  const targetDbName = health?.databases?.target?.database || health?.database;

  return (
    <header className="fixed top-0 left-0 lg:left-[260px] right-0 h-16 bg-white border-b border-slate-200 z-40 flex items-center justify-between px-4 sm:px-6 lg:px-8">
      {/* Left: Mobile Menu + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
          aria-label="Open navigation menu"
        >
          <span className="material-symbols-outlined text-[20px]">menu</span>
        </button>

        <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
          <span className="font-medium text-slate-400 hover:text-slate-600 transition-colors hidden sm:inline">
            DataTrace AI
          </span>
          <span className="text-slate-300 hidden sm:inline">/</span>
          <span className="font-semibold text-slate-800 truncate">
            {pageTitle}
          </span>
        </div>
      </div>

      {/* Right: DB Health Status + Refresh */}
      <div className="flex items-center gap-3 shrink-0">
        {healthLoading ? (
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-xs font-mono text-slate-600 border border-slate-200">
            <span className="w-2 h-2 rounded-full bg-slate-400 animate-pulse" />
            <span>Checking DB pool...</span>
          </div>
        ) : isConnected ? (
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-xs font-mono font-medium text-emerald-700 border border-emerald-200">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Connected: {targetDbName}</span>
          </div>
        ) : (
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-xs font-mono font-medium text-rose-700 border border-rose-200">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            <span>DB Disconnected</span>
          </div>
        )}

        <button
          type="button"
          onClick={onRefreshHealth}
          disabled={healthLoading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs font-medium transition-colors shadow-xs disabled:opacity-60"
        >
          <span
            className={`material-symbols-outlined text-[16px] text-slate-500 ${
              healthLoading ? 'animate-spin' : ''
            }`}
          >
            refresh
          </span>
          <span className="hidden md:inline">Refresh</span>
        </button>
      </div>
    </header>
  );
}
