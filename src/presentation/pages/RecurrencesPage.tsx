import React, { useMemo, useState } from 'react';
import {
  Plus,
  PauseCircle,
  PlayCircle,
  Sparkles,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import {
  Category,
  PaymentMethod,
  RecurringRule,
  TransactionType
} from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';
import { getLocalTodayISO } from '@/domain/value-objects/LocalDate';
import { RecurringRuleUpdatePayload } from '@/App';

interface RecurrencesPageProps {
  rules: RecurringRule[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  onCreateRule: (rule: Omit<RecurringRule, 'id'>) => Promise<void>;
  onUpdateRule: (
    id: string,
    patch: RecurringRuleUpdatePayload,
    propagateFuture: boolean
  ) => Promise<void>;
  onDeleteRule: (id: string, removeFuturePredicted: boolean) => Promise<void>;
  onToggleRuleActive: (rule: RecurringRule) => Promise<void>;
  onCreateSuggestedRules: () => Promise<void>;
}

export const RecurrencesPage: React.FC<RecurrencesPageProps> = ({
  rules,
  categories,
  paymentMethods,
  onCreateRule,
  onUpdateRule,
  onDeleteRule,
  onToggleRuleActive,
  onCreateSuggestedRules
}) => {
  const [description, setDescription] = useState('');
  const [type, setType] = useState<TransactionType>('Despesa Fixa');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [isEstimate, setIsEstimate] = useState(false);
  const [frequency, setFrequency] = useState<'mensal' | 'anual'>('mensal');
  const [dayOfMonth, setDayOfMonth] = useState(5);
  const [monthOfYear, setMonthOfYear] = useState<number>(11);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Modal de edição de recorrência
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editType, setEditType] = useState<TransactionType>('Despesa Fixa');
  const [editCatId, setEditCatId] = useState('');
  const [editPmId, setEditPmId] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editIsEstimate, setEditIsEstimate] = useState(false);
  const [editFrequency, setEditFrequency] = useState<'mensal' | 'anual'>('mensal');
  const [editDay, setEditDay] = useState(5);
  const [editMonth, setEditMonth] = useState(11);
  const [propagateFuture, setPropagateFuture] = useState(true);
  const [updatingRule, setUpdatingRule] = useState(false);

  // Modal de exclusão de recorrência
  const [deletingRule, setDeletingRule] = useState<RecurringRule | null>(null);
  const [removeFuturePredicted, setRemoveFuturePredicted] = useState(true);
  const [removingRule, setRemovingRule] = useState(false);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const pmMap = useMemo(() => new Map(paymentMethods.map((p) => [p.id, p.name])), [paymentMethods]);
  const activeCategories = useMemo(() => categories.filter((c) => c.active), [categories]);
  const activePaymentMethods = useMemo(
    () => paymentMethods.filter((p) => p.active),
    [paymentMethods]
  );

  const handleCategoryChange = (newCatId: string) => {
    setCategoryId(newCatId);
    const found = catMap.get(newCatId);
    if (found) setType(found.defaultType);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!description.trim() || !amountInput) return;

    const parsed = Money.tryParseBRL(amountInput);
    if (!parsed || parsed.abs().cents <= 0) {
      setFeedback({ type: 'error', message: 'Informe um valor válido maior que zero.' });
      return;
    }

    setCreating(true);
    try {
      await onCreateRule({
        description: description.trim(),
        type,
        categoryId: categoryId || null,
        paymentMethodId: paymentMethodId || null,
        amountCents: parsed.abs().cents,
        isEstimate,
        frequency,
        dayOfMonth: Math.min(31, Math.max(1, dayOfMonth)),
        monthOfYear: frequency === 'anual' ? monthOfYear : null,
        startDate: getLocalTodayISO(),
        endDate: null,
        active: true
      });

      setDescription('');
      setAmountInput('');
      setFeedback({
        type: 'success',
        message: 'Regra de recorrência criada e ocorrências futuras geradas.'
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao criar regra de recorrência.'
      });
    } finally {
      setCreating(false);
    }
  };

  const openEditRuleModal = (rule: RecurringRule) => {
    setEditingRule(rule);
    setEditDesc(rule.description);
    setEditType(rule.type);
    setEditCatId(rule.categoryId ?? '');
    setEditPmId(rule.paymentMethodId ?? '');
    setEditAmount(Money.fromCents(rule.amountCents).formatInputBRL());
    setEditIsEstimate(rule.isEstimate);
    setEditFrequency(rule.frequency);
    setEditDay(rule.dayOfMonth);
    setEditMonth(rule.monthOfYear ?? 11);
    setPropagateFuture(true);
    setFeedback(null);
  };

  const handleSaveRuleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRule) return;
    setFeedback(null);

    const parsed = Money.tryParseBRL(editAmount);
    if (!editDesc.trim() || !parsed || parsed.abs().cents <= 0) {
      setFeedback({ type: 'error', message: 'Preencha descrição e valor válidos.' });
      return;
    }

    setUpdatingRule(true);
    try {
      await onUpdateRule(
        editingRule.id,
        {
          description: editDesc.trim(),
          type: editType,
          categoryId: editCatId || null,
          paymentMethodId: editPmId || null,
          amountCents: parsed.abs().cents,
          isEstimate: editIsEstimate,
          frequency: editFrequency,
          dayOfMonth: Math.min(31, Math.max(1, editDay)),
          monthOfYear: editFrequency === 'anual' ? editMonth : null
        },
        propagateFuture
      );
      setEditingRule(null);
      setFeedback({ type: 'success', message: 'Regra de recorrência atualizada.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao atualizar regra.'
      });
    } finally {
      setUpdatingRule(false);
    }
  };

  const handleConfirmRuleDelete = async () => {
    if (!deletingRule) return;
    setFeedback(null);
    setRemovingRule(true);
    try {
      await onDeleteRule(deletingRule.id, removeFuturePredicted);
      setDeletingRule(null);
      setFeedback({ type: 'success', message: 'Regra de recorrência excluída.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao excluir regra.'
      });
    } finally {
      setRemovingRule(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Recorrências</h2>
          <p className="text-sm text-slate-500">
            Regras mensais ou anuais com geração idempotente até 12 meses à frente
          </p>
        </div>

        {rules.length === 0 && (
          <button
            type="button"
            onClick={async () => {
              setFeedback(null);
              try {
                await onCreateSuggestedRules();
                setFeedback({ type: 'success', message: 'Recorrências sugeridas criadas.' });
              } catch (err) {
                setFeedback({
                  type: 'error',
                  message: err instanceof Error ? err.message : 'Erro ao criar sugestões.'
                });
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold self-start"
          >
            <Sparkles className="w-4 h-4" />
            Criar recorrências sugeridas
          </button>
        )}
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

      <form
        onSubmit={handleAdd}
        className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
      >
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Descrição</label>
          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Aluguel, 13º, Bônus..."
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Categoria</label>
          <select
            value={categoryId}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          >
            <option value="">Selecione...</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tipo</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as TransactionType)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          >
            <option value="Despesa Fixa">Despesa Fixa</option>
            <option value="Despesa Variável">Despesa Variável</option>
            <option value="Entrada">Entrada</option>
            <option value="Investimento / Aporte">Investimento / Aporte</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Frequência</label>
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as 'mensal' | 'anual')}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          >
            <option value="mensal">Mensal</option>
            <option value="anual">Anual</option>
          </select>
        </div>

        <div className="flex gap-2">
          <div className="w-20">
            <label className="block text-xs font-medium text-slate-600 mb-1">Dia</label>
            <input
              type="number"
              min={1}
              max={31}
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
            />
          </div>
          {frequency === 'anual' && (
            <div className="w-20">
              <label className="block text-xs font-medium text-slate-600 mb-1">Mês</label>
              <input
                type="number"
                min={1}
                max={12}
                value={monthOfYear}
                onChange={(e) => setMonthOfYear(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
              />
            </div>
          )}
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-600 mb-1">Valor</label>
            <input
              type="text"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0,00"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="self-end p-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        <div className="lg:col-span-6 flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-600">
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={isEstimate}
              onChange={(e) => setIsEstimate(e.target.checked)}
            />
            Valor estimado (contas variáveis)
          </label>
          <select
            value={paymentMethodId}
            onChange={(e) => setPaymentMethodId(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
          >
            <option value="">Forma de pagamento...</option>
            {activePaymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {rules.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Nenhuma regra de recorrência cadastrada ainda.
          </div>
        ) : (
          rules.map((r) => (
            <div
              key={r.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {r.description}{' '}
                  {r.isEstimate && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                      Estimado
                    </span>
                  )}
                  {!r.active && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px]">
                      Pausada
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {r.frequency === 'mensal'
                    ? `Todo dia ${r.dayOfMonth}`
                    : `Anual dia ${r.dayOfMonth}/${String(r.monthOfYear ?? 1).padStart(2, '0')}`}{' '}
                  · {r.categoryId ? catMap.get(r.categoryId)?.name : r.type}
                  {r.paymentMethodId ? ` · ${pmMap.get(r.paymentMethodId)}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900 mr-1">
                  {Money.fromCents(r.amountCents).formatBRL()}
                </span>
                <button
                  type="button"
                  onClick={() => openEditRuleModal(r)}
                  title="Editar recorrência"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-medium"
                >
                  <Pencil className="w-3.5 h-3.5" /> Editar
                </button>
                <button
                  type="button"
                  onClick={() => onToggleRuleActive(r)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium ${
                    r.active
                      ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  {r.active ? (
                    <>
                      <PauseCircle className="w-3.5 h-3.5" /> Pausar
                    </>
                  ) : (
                    <>
                      <PlayCircle className="w-3.5 h-3.5" /> Ativar
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeletingRule(r);
                    setRemoveFuturePredicted(true);
                  }}
                  title="Excluir recorrência"
                  aria-label={`Excluir recorrência ${r.description}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal de Edição de Recorrência */}
      {editingRule && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Editar recorrência</h3>
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRuleEdit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Descrição</label>
                <input
                  type="text"
                  required
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
                  <select
                    value={editCatId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setEditCatId(nextId);
                      const found = catMap.get(nextId);
                      if (found) setEditType(found.defaultType);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as TransactionType)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Despesa Fixa">Despesa Fixa</option>
                    <option value="Despesa Variável">Despesa Variável</option>
                    <option value="Entrada">Entrada</option>
                    <option value="Investimento / Aporte">Investimento / Aporte</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Frequência</label>
                  <select
                    value={editFrequency}
                    onChange={(e) => setEditFrequency(e.target.value as 'mensal' | 'anual')}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    <option value="mensal">Mensal</option>
                    <option value="anual">Anual</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Dia</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={editDay}
                    onChange={(e) => setEditDay(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>

                {editFrequency === 'anual' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Mês</label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={editMonth}
                      onChange={(e) => setEditMonth(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                    />
                  </div>
                )}

                <div className={editFrequency === 'anual' ? '' : 'col-span-2'}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Valor (R$)</label>
                  <input
                    type="text"
                    required
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Forma de Pagamento
                  </label>
                  <select
                    value={editPmId}
                    onChange={(e) => setEditPmId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    <option value="">Nenhuma</option>
                    {paymentMethods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 pt-4">
                  <input
                    type="checkbox"
                    checked={editIsEstimate}
                    onChange={(e) => setEditIsEstimate(e.target.checked)}
                  />
                  Valor estimado
                </label>
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <input
                  type="checkbox"
                  checked={propagateFuture}
                  onChange={(e) => setPropagateFuture(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Atualizar ocorrências futuras previstas que ainda não foram editadas manualmente
                </span>
              </label>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingRule(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updatingRule}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {updatingRule ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Exclusão de Recorrência */}
      {deletingRule && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Excluir recorrência?</h3>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja excluir a regra <strong>{deletingRule.description}</strong>?
            </p>
            <label className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <input
                type="checkbox"
                checked={removeFuturePredicted}
                onChange={(e) => setRemoveFuturePredicted(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Remover também ocorrências futuras previstas não editadas manualmente (lançamentos
                já realizados permanecem intactos)
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingRule(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={removingRule}
                onClick={handleConfirmRuleDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {removingRule ? 'Excluindo...' : 'Excluir regra'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
