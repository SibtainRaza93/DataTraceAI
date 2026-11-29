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
    <header className="fixed top-0 left-0 lg:left-[260px] right-0 h-16 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] z-40 flex items-center justify-between px-space-lg lg:px-space-xl">
      {/* Left: Mobile Menu + Breadcrumb */}
      <div className="flex items-center gap-space-md min-w-0">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="lg:hidden p-space-xs rounded hover:bg-surface-container-low text-on-surface"
          aria-label="Open navigation menu"
        >
          <span className="material-symbols-outlined text-[20px]">menu</span>
        </button>

        <div className="flex items-center gap-space-xs font-label-md text-label-md text-on-surface-variant min-w-0">
          <span className="font-headline-sm text-headline-sm text-on-surface truncate">
            DataTrace AI
          </span>
          <span className="text-outline">/</span>
          <span className="font-label-md text-label-md text-on-surface-variant bg-surface-container-high px-space-xs py-space-2xs rounded truncate">
            {pageTitle}
          </span>
        </div>
      </div>

      {/* Right: Real DB Health Status + Refresh */}
      <div className="flex items-center gap-space-md shrink-0">
        {healthLoading ? (
          <div className="hidden md:flex items-center gap-space-2xs px-space-sm py-space-2xs rounded bg-surface-container-low font-code-sm text-code-sm text-on-surface-variant">
            <span className="w-2 h-2 rounded-full bg-outline animate-pulse" />
            <span>Checking connection...</span>
          </div>
        ) : isConnected ? (
          <div className="hidden md:flex items-center gap-space-2xs px-space-sm py-space-2xs rounded bg-surface-container-low font-code-sm text-code-sm text-secondary">
            <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
            <span>Connected: {targetDbName}</span>
          </div>
        ) : (
          <div className="hidden md:flex items-center gap-space-2xs px-space-sm py-space-2xs rounded bg-error-container/60 font-code-sm text-code-sm text-on-error-container">
            <span className="w-2 h-2 rounded-full bg-error" />
            <span>Backend Disconnected</span>
          </div>
        )}

        <button
          type="button"
          onClick={onRefreshHealth}
          disabled={healthLoading}
          className="flex items-center gap-space-2xs px-space-sm py-space-2xs rounded bg-surface-container-low hover:bg-surface-container hover:text-on-surface text-on-surface-variant font-label-md text-label-md transition-colors disabled:opacity-60"
        >
          <span
            className={`material-symbols-outlined text-[18px] ${
              healthLoading ? 'animate-spin' : ''
            }`}
          >
            refresh
          </span>
          <span className="hidden sm:inline">Refresh Status</span>
        </button>
      </div>
    </header>
  );
}
