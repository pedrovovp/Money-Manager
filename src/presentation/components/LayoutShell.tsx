import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  ListOrdered,
  Repeat,
  Table2,
  PieChart,
  Upload,
  Settings,
  LogOut,
  Download
} from 'lucide-react';

interface LayoutShellProps {
  onLogout: () => void;
  onExportBackup: (format: 'xlsx' | 'csv') => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Início', shortLabel: 'Início', icon: LayoutDashboard },
  { to: '/lancamentos', label: 'Lançamentos', shortLabel: 'Lançam.', icon: ListOrdered },
  { to: '/recorrencias', label: 'Recorrências', shortLabel: 'Recorr.', icon: Repeat },
  { to: '/resumo', label: 'Resumo', shortLabel: 'Resumo', icon: Table2 },
  { to: '/graficos', label: 'Gráficos', shortLabel: 'Gráficos', icon: PieChart },
  { to: '/importar', label: 'Importar', shortLabel: 'Importar', icon: Upload },
  { to: '/configuracoes', label: 'Configurações', shortLabel: 'Config.', icon: Settings }
];

export const LayoutShell: React.FC<LayoutShellProps> = ({ onLogout, onExportBackup }) => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Header Mobile */}
      <header className="md:hidden sticky top-0 z-30 bg-slate-900 text-slate-100 px-4 py-3 flex items-center justify-between border-b border-slate-800">
        <div>
          <h1 className="text-sm font-bold tracking-tight">Controle Financeiro</h1>
          <p className="text-[11px] text-slate-400">Competência & Previsão</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onExportBackup('xlsx')}
            title="Exportar backup (.xlsx)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            title="Sair"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Sidebar Desktop */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800">
        <div className="p-5 border-b border-slate-800">
          <h1 className="text-lg font-bold tracking-tight">Controle Financeiro</h1>
          <p className="text-xs text-slate-400 mt-0.5">Competência & Previsão</p>
        </div>
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="p-3 border-t border-slate-800 space-y-2">
          <button
            type="button"
            onClick={() => onExportBackup('xlsx')}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar backup (.xlsx)
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair
          </button>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <main className="flex-1 md:pl-64 pb-20 md:pb-8">
        <div className="max-w-7xl mx-auto p-4 md:p-8">
          <Outlet />
        </div>
      </main>

      {/* Bottom Tabs Mobile (todas as 7 telas) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-40 grid grid-cols-7 py-1.5">
        {NAV_ITEMS.map(({ to, shortLabel, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] font-medium truncate ${
                isActive ? 'text-emerald-600' : 'text-slate-500'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">{shortLabel}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
};
