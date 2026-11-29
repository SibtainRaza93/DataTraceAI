import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  GitFork,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldAlert,
  X,
} from 'lucide-react';
import { APP_ROUTES } from '../routes';

export interface SidebarProps {
  isMobileOpen: boolean;
  isCollapsed: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
}

/**
 * Collapsible enterprise sidebar supporting desktop collapse and mobile drawer navigation.
 */
export default function Sidebar({
  isMobileOpen,
  isCollapsed,
  onCloseMobile,
  onToggleCollapse,
}: SidebarProps) {
  useEffect(() => {
    if (!isMobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border-default bg-surface transition-[width,transform] duration-150 lg:static ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${isCollapsed ? 'w-64 lg:w-[72px]' : 'w-60'}`}
      >
        <div
          className={`flex h-14 items-center border-b border-border-default px-4 ${
            isCollapsed ? 'lg:justify-center lg:px-2' : 'justify-between'
          }`}
        >
          <NavLink
            to="/"
            onClick={onCloseMobile}
            className="flex items-center gap-2.5 rounded-md"
            title="DataTrace AI"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand text-white">
              <GitFork className="h-4 w-4" />
            </div>
            <div className={isCollapsed ? 'lg:hidden' : ''}>
              <span className="block text-sm font-semibold tracking-tight text-ink">
                DataTrace AI
              </span>
              <span className="block text-[11px] font-medium text-ink-muted">
                Lineage &amp; Impact
              </span>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>

          {!isCollapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {isCollapsed && (
          <div className="hidden border-b border-border-default px-2 py-2 lg:flex lg:justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="inline-flex rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        <nav className="flex-1 space-y-1 px-2.5 py-3" aria-label="Primary">
          {!isCollapsed && (
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
              Workspace
            </p>
          )}
          {APP_ROUTES.map((route) => {
            const Icon = route.icon;
            return (
              <NavLink
                key={route.path}
                to={route.path}
                end={route.path === '/'}
                onClick={onCloseMobile}
                title={isCollapsed ? route.label : undefined}
                className={({ isActive }) =>
                  `group flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-sm font-medium transition-colors ${
                    isCollapsed ? 'lg:justify-center lg:px-2' : ''
                  } ${
                    isActive
                      ? 'border-brand-border bg-brand-soft text-brand'
                      : 'border-transparent text-ink-muted hover:bg-surface-subtle hover:text-ink'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive
                          ? 'text-brand'
                          : 'text-ink-muted group-hover:text-ink'
                      }`}
                    />
                    <span className={isCollapsed ? 'lg:hidden' : ''}>
                      {route.label}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-border-default p-2.5">
          {isCollapsed ? (
            <div
              className="hidden justify-center rounded-md border border-brand-border bg-brand-soft p-2 text-brand lg:flex"
              title="Demo Mode — Simulated PostgreSQL"
            >
              <ShieldAlert className="h-4 w-4" />
            </div>
          ) : (
            <div className="rounded-md border border-border-default bg-canvas p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  Demo Mode
                </span>
                <span className="rounded-md border border-brand-border bg-brand-soft px-1.5 py-0.5 text-[10px] font-medium text-brand">
                  Simulated
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                Mock metadata for <span className="font-medium text-ink">demo_company</span>. No live PostgreSQL queries.
              </p>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
