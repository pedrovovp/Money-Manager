import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import {
  Category,
  CategoryRule,
  PaymentMethod,
  TransactionType
} from '@/domain/entities/Transaction';

interface SettingsPageProps {
  categories: Category[];
  paymentMethods: PaymentMethod[];
  categoryRules: CategoryRule[];
  onAddCategory: (name: string, defaultType: TransactionType) => Promise<void>;
  onAddCategoryRule: (keyword: string, categoryId: string) => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  categories,
  paymentMethods,
  categoryRules,
  onAddCategory,
  onAddCategoryRule
}) => {
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('Despesa Variável');
  const [keyword, setKeyword] = useState('');
  const [ruleCatId, setRuleCatId] = useState('');

  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Configurações</h2>
        <p className="text-sm text-slate-500">
          Categorias, formas de pagamento e regras automáticas por palavra-chave
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Categorias */}
        <section className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Categorias</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!catName.trim()) return;
              await onAddCategory(catName.trim(), catType);
              setCatName('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Nova categoria..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={catType}
              onChange={(e) => setCatType(e.target.value as TransactionType)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            >
              <option value="Despesa Variável">Despesa Variável</option>
              <option value="Despesa Fixa">Despesa Fixa</option>
              <option value="Entrada">Entrada</option>
              <option value="Investimento / Aporte">Investimento / Aporte</option>
            </select>
            <button
              type="submit"
              className="p-2.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-sm">
            {categories.map((c) => (
              <li key={c.id} className="py-2 flex items-center justify-between">
                <span className="font-medium text-slate-800">{c.name}</span>
                <span className="text-xs text-slate-500">{c.defaultType}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Regras por palavra-chave & Formas de Pagamento */}
        <section className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">
            Regras de Categorização (Importação)
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!keyword.trim() || !ruleCatId) return;
              await onAddCategoryRule(keyword.trim(), ruleCatId);
              setKeyword('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Palavra-chave (ex.: Shopee, Saneago)"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={ruleCatId}
              onChange={(e) => setRuleCatId(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            >
              <option value="">Categoria...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="p-2.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <ul className="divide-y divide-slate-100 max-h-48 overflow-y-auto text-sm">
            {categoryRules.map((r) => (
              <li key={r.id} className="py-2 flex items-center justify-between">
                <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded">
                  {r.keyword}
                </span>
                <span className="text-xs text-slate-700">
                  → {catMap.get(r.categoryId) ?? '—'}
                </span>
              </li>
            ))}
          </ul>

          <div className="pt-3 border-t border-slate-100">
            <h4 className="text-xs font-semibold text-slate-500 uppercase mb-2">
              Formas de Pagamento Ativas
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {paymentMethods.map((pm) => (
                <span
                  key={pm.id}
                  className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium"
                >
                  {pm.name}
                </span>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
