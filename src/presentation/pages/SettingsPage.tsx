import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  RotateCcw,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import {
  Category,
  CategoryRule,
  PaymentMethod,
  RecurringRule,
  Transaction,
  TransactionType
} from '@/domain/entities/Transaction';
import { CategoryPayload } from '@/App';

interface SettingsPageProps {
  categories: Category[];
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  paymentMethods: PaymentMethod[];
  categoryRules: CategoryRule[];
  onAddCategory: (payload: CategoryPayload) => Promise<void>;
  onUpdateCategory: (id: string, payload: CategoryPayload) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onRestoreDefaultCatalogs: () => Promise<void>;
  onAddCategoryRule: (keyword: string, categoryId: string) => Promise<void>;
  onDeleteCategoryRule: (id: string) => Promise<void>;
}

const COLOR_PALETTE = [
  '#10b981',
  '#3b82f6',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#0ea5e9',
  '#6366f1',
  '#eab308',
  '#64748b'
] as const;

export const SettingsPage: React.FC<SettingsPageProps> = ({
  categories,
  transactions,
  recurringRules,
  paymentMethods,
  categoryRules,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onRestoreDefaultCatalogs,
  onAddCategoryRule,
  onDeleteCategoryRule
}) => {
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('Despesa Variável');
  const [catColor, setCatColor] = useState<string>(COLOR_PALETTE[0]);
  const [savingCat, setSavingCat] = useState(false);

  // Edição inline de categoria
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatType, setEditCatType] = useState<TransactionType>('Despesa Variável');
  const [editCatColor, setEditCatColor] = useState('#64748b');
  const [updatingCat, setUpdatingCat] = useState(false);

  // Confirmação de remoção de categoria
  const [deletingCat, setDeletingCat] = useState<Category | null>(null);
  const [removingCat, setRemovingCat] = useState(false);

  // Regras
  const [keyword, setKeyword] = useState('');
  const [ruleCatId, setRuleCatId] = useState('');
  const [savingRule, setSavingRule] = useState(false);

  // Feedback
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [restoring, setRestoring] = useState(false);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const usageByCategoryId = useMemo(() => {
    const map = new Map<string, { txCount: number; ruleCount: number }>();
    for (const c of categories) {
      map.set(c.id, { txCount: 0, ruleCount: 0 });
    }
    for (const tx of transactions) {
      if (tx.categoryId && map.has(tx.categoryId)) {
        map.get(tx.categoryId)!.txCount += 1;
      }
    }
    for (const r of recurringRules) {
      if (r.categoryId && map.has(r.categoryId)) {
        map.get(r.categoryId)!.ruleCount += 1;
      }
    }
    return map;
  }, [categories, transactions, recurringRules]);

  const pickNextUnusedColor = (currentCount: number): string => {
    return COLOR_PALETTE[(currentCount + 1) % COLOR_PALETTE.length] ?? '#64748b';
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmed = catName.trim();
    if (!trimmed) return;

    setSavingCat(true);
    try {
      await onAddCategory({
        name: trimmed,
        defaultType: catType,
        color: catColor
      });
      setCatName('');
      setCatColor(pickNextUnusedColor(categories.length));
      setFeedback({ type: 'success', message: `Categoria "${trimmed}" adicionada.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao adicionar categoria.'
      });
    } finally {
      setSavingCat(false);
    }
  };

  const startEditCategory = (cat: Category) => {
    setEditingCatId(cat.id);
    setEditCatName(cat.name);
    setEditCatType(cat.defaultType);
    setEditCatColor(cat.color);
    setFeedback(null);
  };

  const handleSaveEditCategory = async (id: string) => {
    setFeedback(null);
    const trimmed = editCatName.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', message: 'O nome da categoria não pode ficar vazio.' });
      return;
    }

    setUpdatingCat(true);
    try {
      await onUpdateCategory(id, {
        name: trimmed,
        defaultType: editCatType,
        color: editCatColor
      });
      setEditingCatId(null);
      setFeedback({ type: 'success', message: `Categoria "${trimmed}" atualizada.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao atualizar categoria.'
      });
    } finally {
      setUpdatingCat(false);
    }
  };

  const handleConfirmRemoveCategory = async () => {
    if (!deletingCat) return;
    setFeedback(null);
    setRemovingCat(true);
    try {
      const removedName = deletingCat.name;
      await onDeleteCategory(deletingCat.id);
      if (editingCatId === deletingCat.id) setEditingCatId(null);
      setDeletingCat(null);
      setFeedback({ type: 'success', message: `Categoria "${removedName}" removida.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao remover categoria.'
      });
    } finally {
      setRemovingCat(false);
    }
  };

  const handleRestoreDefaults = async () => {
    setFeedback(null);
    setRestoring(true);
    try {
      await onRestoreDefaultCatalogs();
      setFeedback({
        type: 'success',
        message: 'Categorias e formas de pagamento padrão restauradas.'
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao restaurar padrões.'
      });
    } finally {
      setRestoring(false);
    }
  };

  const deletingUsage = deletingCat ? usageByCategoryId.get(deletingCat.id) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Configurações</h2>
          <p className="text-sm text-slate-500">
            Adicione, edite ou remova categorias e configure regras automáticas de importação
          </p>
        </div>

        <button
          type="button"
          disabled={restoring}
          onClick={handleRestoreDefaults}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 self-start disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {restoring ? 'Restaurando...' : 'Restaurar categorias padrão'}
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Categorias */}
        <section className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              Categorias ({categories.length})
            </h3>
          </div>

          <form onSubmit={handleCreateCategory} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Nome da nova categoria..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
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
                disabled={savingCat || !catName.trim()}
                title="Adicionar categoria"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar</span>
              </button>
            </div>

            {/* Seletor de cor */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">Cor no gráfico:</span>
              {COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setCatColor(hex)}
                  aria-label={`Selecionar cor ${hex}`}
                  className={`w-5 h-5 rounded-full transition-transform ${
                    catColor === hex ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <input
                type="color"
                value={catColor}
                onChange={(e) => setCatColor(e.target.value)}
                aria-label="Cor personalizada"
                className="w-6 h-6 rounded border border-slate-300 cursor-pointer bg-transparent p-0"
              />
            </div>
          </form>

          {categories.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              Nenhuma categoria cadastrada. Adicione acima ou clique em &ldquo;Restaurar categorias
              padrão&rdquo;.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-96 overflow-y-auto text-sm">
              {categories.map((c) => {
                const isEditing = editingCatId === c.id;
                const usage = usageByCategoryId.get(c.id);

                if (isEditing) {
                  return (
                    <li key={c.id} className="py-2.5 space-y-2 bg-slate-50 px-2 rounded-lg">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="color"
                          value={editCatColor}
                          onChange={(e) => setEditCatColor(e.target.value)}
                          className="w-8 h-8 rounded border border-slate-300 cursor-pointer self-center"
                        />
                        <input
                          type="text"
                          value={editCatName}
                          onChange={(e) => setEditCatName(e.target.value)}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                        <select
                          value={editCatType}
                          onChange={(e) => setEditCatType(e.target.value as TransactionType)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                        >
                          <option value="Despesa Variável">Despesa Variável</option>
                          <option value="Despesa Fixa">Despesa Fixa</option>
                          <option value="Entrada">Entrada</option>
                          <option value="Investimento / Aporte">Investimento / Aporte</option>
                        </select>
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingCatId(null)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 hover:bg-slate-100"
                        >
                          <X className="w-3.5 h-3.5" /> Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={updatingCat}
                          onClick={() => handleSaveEditCategory(c.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" /> Salvar
                        </button>
                      </div>
                    </li>
                  );
                }

                return (
                  <li
                    key={c.id}
                    className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 px-1 rounded-lg"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 truncate">{c.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {c.defaultType}
                          {usage && usage.txCount > 0 ? ` · ${usage.txCount} lanç.` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditCategory(c)}
                        title="Editar categoria"
                        aria-label={`Editar categoria ${c.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingCat(c)}
                        title="Remover categoria"
                        aria-label={`Remover categoria ${c.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Regras por palavra-chave & Formas de Pagamento */}
        <section className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">
            Regras de Categorização (Importação)
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setFeedback(null);
              if (!keyword.trim() || !ruleCatId) return;
              setSavingRule(true);
              try {
                await onAddCategoryRule(keyword.trim(), ruleCatId);
                setKeyword('');
                setFeedback({ type: 'success', message: 'Regra de categorização adicionada.' });
              } catch (err) {
                setFeedback({
                  type: 'error',
                  message: err instanceof Error ? err.message : 'Erro ao salvar regra.'
                });
              } finally {
                setSavingRule(false);
              }
            }}
            className="flex flex-col sm:flex-row gap-2"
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
              disabled={savingRule || !keyword.trim() || !ruleCatId}
              className="p-2.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          {categoryRules.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              Nenhuma regra personalizada criada ainda.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto text-sm">
              {categoryRules.map((r) => (
                <li key={r.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded truncate">
                      {r.keyword}
                    </span>
                    <span className="text-xs text-slate-700 truncate">
                      → {catMap.get(r.categoryId) ?? '—'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setFeedback(null);
                      try {
                        await onDeleteCategoryRule(r.id);
                        setFeedback({ type: 'success', message: 'Regra removida.' });
                      } catch (err) {
                        setFeedback({
                          type: 'error',
                          message: err instanceof Error ? err.message : 'Erro ao remover regra.'
                        });
                      }
                    }}
                    title="Remover regra"
                    aria-label={`Remover regra ${r.keyword}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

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

      {/* Modal de Confirmação de Remoção de Categoria */}
      {deletingCat && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Remover categoria?</h3>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja remover a categoria <strong>{deletingCat.name}</strong>?
            </p>
            {deletingUsage && (deletingUsage.txCount > 0 || deletingUsage.ruleCount > 0) && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                {deletingUsage.txCount > 0 && (
                  <p>
                    <strong>{deletingUsage.txCount}</strong>{' '}
                    {deletingUsage.txCount === 1
                      ? 'lançamento vinculado ficará'
                      : 'lançamentos vinculados ficarão'}{' '}
                    como <strong>Sem categoria</strong> (os lançamentos não serão excluídos).
                  </p>
                )}
                {deletingUsage.ruleCount > 0 && (
                  <p>
                    <strong>{deletingUsage.ruleCount}</strong>{' '}
                    {deletingUsage.ruleCount === 1
                      ? 'regra de recorrência ficará'
                      : 'regras de recorrência ficarão'}{' '}
                    sem categoria associada.
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingCat(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={removingCat}
                onClick={handleConfirmRemoveCategory}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {removingCat ? 'Removendo...' : 'Remover categoria'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
