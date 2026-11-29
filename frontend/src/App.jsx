import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import { checkDbHealth } from './services/api';
import Assets from './pages/Assets';
import Connection from './pages/Connection';
import Dashboard from './pages/Dashboard';
import Lineage from './pages/Lineage';
import Reports from './pages/Reports';
import Simulator from './pages/Simulator';

const ROUTE_TITLES = {
  '/': 'Overview Dashboard',
  '/connection': 'Database Connection',
  '/assets': 'Asset Catalog',
  '/lineage': 'Data Lineage',
  '/simulator': 'Impact Simulator',
  '/reports': 'Reports & History',
};

export default function App() {
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState(null);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const data = await checkDbHealth();
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setHealthError(err?.message || 'Unable to verify database health.');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const pageTitle = ROUTE_TITLES[location.pathname] || 'DataTrace AI';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 antialiased font-sans">
      <Sidebar
        health={health}
        healthLoading={healthLoading}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="lg:pl-[260px] min-h-screen flex flex-col">
        <Navbar
          pageTitle={pageTitle}
          health={health}
          healthLoading={healthLoading}
          onRefreshHealth={loadHealth}
          onOpenSidebar={() => setSidebarOpen(true)}
        />

        <main className="flex-1 w-full pt-16 bg-slate-50">
          <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <Routes>
              <Route
                path="/"
                element={
                  <Dashboard
                    health={health}
                    healthLoading={healthLoading}
                    healthError={healthError}
                  />
                }
              />
              <Route path="/connection" element={<Connection />} />
              <Route path="/assets" element={<Assets />} />
              <Route path="/lineage" element={<Lineage />} />
              <Route path="/simulator" element={<Simulator />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </main>
      </div>
    </div>
  );
}
