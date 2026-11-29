import { useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import { AnalysisHistoryProvider } from './context/AnalysisHistoryContext';
import { ConnectionProvider, useConnection } from './context/ConnectionContext';
import Assets from './pages/Assets';
import Connection from './pages/Connection';
import Dashboard from './pages/Dashboard';
import Lineage from './pages/Lineage';
import Reports from './pages/Reports';
import Simulator from './pages/Simulator';
import { APP_ROUTES } from './routes';

function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();
  const { connectionPhase, connectionStatus } = useConnection();

  const activeRoute =
    APP_ROUTES.find((route) => route.path === location.pathname) ??
    APP_ROUTES[0];

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-canvas text-ink">
      <Sidebar
        isMobileOpen={mobileMenuOpen}
        isCollapsed={sidebarCollapsed}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar
          currentTitle={activeRoute?.label ?? 'Dashboard'}
          connectionStatus={connectionStatus}
          connectionPhase={connectionPhase}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/dashboard" element={<Navigate to="/" replace />} />
            <Route path="/connection" element={<Connection />} />
            <Route path="/assets" element={<Assets />} />
            <Route path="/lineage" element={<Lineage />} />
            <Route path="/simulator" element={<Simulator />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

/**
 * Root application component configuring shared connection context and client-side routing.
 */
export default function App() {
  return (
    <BrowserRouter>
      <ConnectionProvider>
        <AnalysisHistoryProvider>
          <AppShell />
        </AnalysisHistoryProvider>
      </ConnectionProvider>
    </BrowserRouter>
  );
}
