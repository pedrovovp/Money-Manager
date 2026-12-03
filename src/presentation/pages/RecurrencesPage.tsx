import React, { useState } from 'react';
import { Plus, PauseCircle, PlayCircle, Sparkles } from 'lucide-react';
import {
  Category,
  PaymentMethod,
  RecurringRule,
  TransactionType
} from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';

interface RecurrencesPageProps {
  rules: RecurringRule[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  onCreateRule: (rule: Omit<RecurringRule, 'id'>) => Promise<void>;
  onToggleRuleActive: (rule: RecurringRule) => Promise<void>;
  onCreateSuggestedRules: () => Promise<void>;
}

export const RecurrencesPage: React.FC<RecurrencesPageProps> = ({
  rules,
  categories,
  paymentMethods,
  onCreateRule,
  onToggleRuleActive,
  onCreateSuggestedRules
}) => {
  const todayISO = new Date().toISOString().slice(0, 10);
  const [description, setDescription] = useState('');
  const [type, setType] = useState<TransactionType>('Despesa Fixa');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [isEstimate, setIsEstimate] = useState(false);
  const [frequency, setFrequency] = useState<'mensal' | 'anual'>('mensal');
  const [dayOfMonth, setDayOfMonth] = useState(5);
  const [monthOfYear, setMonthOfYear] = useState<number>(11);

  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const pmMap = new Map(paymentMethods.map((p) => [p.id, p.name]));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !amountInput) return;
    const cents = Money.parseBRL(amountInput).abs().cents;
    if (cents <= 0) return;

    await onCreateRule({
      description: description.trim(),
      type,
      categoryId: categoryId || null,
      paymentMethodId: paymentMethodId || null,
      amountCents: cents,
      isEstimate,
      frequency,
      dayOfMonth: Math.min(31, Math.max(1, dayOfMonth)),
      monthOfYear: frequency === 'anual' ? monthOfYear : null,
      startDate: todayISO,
      endDate: null,
      active: true
    });

    setDescription('');
    setAmountInput('');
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
            onClick={onCreateSuggestedRules}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold self-start"
          >
            <Sparkles className="w-4 h-4" />
            Criar recorrências sugeridas
          </button>
        )}
      </div>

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
          <label className="block text-xs font-medium text-slate-600 mb-1">Categoria</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          >
            <option value="">Selecione...</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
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
            className="self-end p-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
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
            {paymentMethods.map((p) => (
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
                </p>
                <p className="text-xs text-slate-500">
                  {r.frequency === 'mensal'
                    ? `Todo dia ${r.dayOfMonth}`
                    : `Anual dia ${r.dayOfMonth}/${r.monthOfYear}`}{' '}
                  · {r.categoryId ? catMap.get(r.categoryId) : r.type}
                  {r.paymentMethodId ? ` · ${pmMap.get(r.paymentMethodId)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-slate-900">
                  {Money.fromCents(r.amountCents).formatBRL()}
                </span>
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
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
