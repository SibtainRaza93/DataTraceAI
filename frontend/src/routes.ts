import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
  Database,
  Layers,
  GitBranch,
  FlaskConical,
  FileBarChart2,
} from 'lucide-react';

export interface AppRoute {
  path: string;
  label: string;
  summary: string;
  icon: LucideIcon;
}

export const APP_ROUTES: readonly AppRoute[] = [
  {
    path: '/',
    label: 'Dashboard',
    summary: 'Overview and initialization status for DataTrace AI.',
    icon: LayoutDashboard,
  },
  {
    path: '/connection',
    label: 'Connection',
    summary: 'Database source connection configuration placeholder.',
    icon: Database,
  },
  {
    path: '/assets',
    label: 'Assets',
    summary: 'Cataloged schemas, tables, and columns placeholder.',
    icon: Layers,
  },
  {
    path: '/lineage',
    label: 'Lineage',
    summary: 'Interactive upstream and downstream lineage graph placeholder.',
    icon: GitBranch,
  },
  {
    path: '/simulator',
    label: 'Simulator',
    summary: 'Schema change blast-radius and impact simulation placeholder.',
    icon: FlaskConical,
  },
  {
    path: '/reports',
    label: 'Reports',
    summary: 'Impact assessment and risk summary reports placeholder.',
    icon: FileBarChart2,
  },
] as const;
