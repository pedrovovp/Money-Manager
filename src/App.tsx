import { useCallback, useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Session } from '@supabase/supabase-js';
import { supabase } from '@/infrastructure/supabase/client';
import {
  Category,
  CategoryRule,
  DraftTransaction,
  PaymentMethod,
  RecurringRule,
  Transaction,
  TransactionKind,
  TransactionStatus,
  TransactionType
} from '@/domain/entities/Transaction';
import { RecurrenceEngine } from '@/domain/services/RecurrenceEngine';
import { getLocalTodayISO } from '@/domain/value-objects/LocalDate';
import { ParsedStatementResult } from '@/application/ports/StatementParser';
import { exportTransactionsBackup } from '@/infrastructure/export/BackupExporter';
import { LayoutShell } from '@/presentation/components/LayoutShell';
import { LoginPage } from '@/presentation/pages/LoginPage';
import { HomePage } from '@/presentation/pages/HomePage';
import { TransactionsPage } from '@/presentation/pages/TransactionsPage';
import { RecurrencesPage } from '@/presentation/pages/RecurrencesPage';
import { SummaryMatrixPage } from '@/presentation/pages/SummaryMatrixPage';
import { ChartsPage } from '@/presentation/pages/ChartsPage';
import { ImportPage } from '@/presentation/pages/ImportPage';
import { SettingsPage } from '@/presentation/pages/SettingsPage';

export interface TransactionUpdatePayload {
  date: string;
  type: TransactionType;
  categoryId: string | null;
  description: string;
  paymentMethodId: string | null;
  amountCents: number;
  status: TransactionStatus;
  kind: TransactionKind;
  isRefund: boolean;
}

export interface CategoryPayload {
  name: string;
  defaultType: TransactionType;
  color: string;
}

export interface RecurringRuleUpdatePayload {
  description: string;
  type: TransactionType;
  categoryId: string | null;
  paymentMethodId: string | null;
  amountCents: number;
  isEstimate: boolean;
  frequency: 'mensal' | 'anual';
  dayOfMonth: number;
  monthOfYear?: number | null;
}

async function fetchAllTransactions(): Promise<Record<string, unknown>[]> {
  const pageSize = 1000;
  const allRows: Record<string, unknown>[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .order('date', { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [categoryRules, setCategoryRules] = useState<CategoryRule[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadAllData = useCallback(async () => {
    if (!session?.user) return;

    await supabase.rpc('generate_recurring_occurrences', { p_months_ahead: 12 });

    let [catsRes, pmsRes] = await Promise.all([
      supabase.from('categories').select('*').order('name'),
      supabase.from('payment_methods').select('*').order('name')
    ]);

    // Executa o seed inicial apenas no primeiro acesso (catálogos vazios),
    // evitando recriar categorias que o usuário removeu intencionalmente.
    if (
      catsRes.data &&
      pmsRes.data &&
      catsRes.data.length === 0 &&
      pmsRes.data.length === 0
    ) {
      await supabase.rpc('seed_initial_catalogs');
      [catsRes, pmsRes] = await Promise.all([
        supabase.from('categories').select('*').order('name'),
        supabase.from('payment_methods').select('*').order('name')
      ]);
    }

    const [rulesRes, recRes, rawTxs] = await Promise.all([
      supabase.from('category_rules').select('*').order('priority'),
      supabase.from('recurring_rules').select('*').order('description'),
      fetchAllTransactions()
    ]);

    if (catsRes.data) {
      setCategories(
        catsRes.data.map((c) => ({
          id: c.id,
          name: c.name,
          defaultType: c.default_type,
          color: c.color,
          active: c.active
        }))
      );
    }
    if (pmsRes.data) {
      setPaymentMethods(
        pmsRes.data.map((p) => ({
          id: p.id,
          name: p.name,
          active: p.active
        }))
      );
    }
    if (rulesRes.data) {
      setCategoryRules(
        rulesRes.data.map((r) => ({
          id: r.id,
          keyword: r.keyword,
          categoryId: r.category_id,
          overrideType: r.override_type,
          priority: r.priority
        }))
      );
    }
    if (recRes.data) {
      setRecurringRules(
        recRes.data.map((r) => ({
          id: r.id,
          description: r.description,
          type: r.type,
          categoryId: r.category_id,
          paymentMethodId: r.payment_method_id,
          amountCents: Number(r.amount_cents),
          isEstimate: r.is_estimate,
          frequency: r.frequency,
          dayOfMonth: r.day_of_month,
          monthOfYear: r.month_of_year,
          startDate: r.start_date,
          endDate: r.end_date,
          active: r.active
        }))
      );
    }
    setTransactions(
      rawTxs.map((t) => ({
        id: String(t.id),
        date: String(t.date),
        type: t.type as TransactionType,
        categoryId: (t.category_id as string | null) ?? null,
        description: String(t.description),
        paymentMethodId: (t.payment_method_id as string | null) ?? null,
        amountCents: Number(t.amount_cents),
        status: t.status as TransactionStatus,
        kind: t.kind as TransactionKind,
        isRefund: Boolean(t.is_refund),
        source: t.source as Transaction['source'],
        cardFinal: (t.card_final as string | null) ?? null,
        statementRef: (t.statement_ref as string | null) ?? null,
        installmentCurrent: (t.installment_current as number | null) ?? null,
        installmentTotal: (t.installment_total as number | null) ?? null,
        originalPurchaseDate: (t.original_purchase_date as string | null) ?? null,
        authorizationCode: (t.authorization_code as string | null) ?? null,
        externalKey: (t.external_key as string | null) ?? null,
        importBatchId: (t.import_batch_id as string | null) ?? null,
        recurringRuleId: (t.recurring_rule_id as string | null) ?? null,
        recurrenceMonth: (t.recurrence_month as string | null) ?? null,
        isModified: Boolean(t.is_modified)
      }))
    );
  }, [session?.user]);

  useEffect(() => {
    if (session?.user) {
      void loadAllData();
    }
  }, [session?.user, loadAllData]);

  if (!authChecked) {
    return <div className="min-h-screen flex items-center justify-center text-sm">Carregando...</div>;
  }

  if (!session?.user) {
    return <LoginPage onLoggedIn={() => void loadAllData()} />;
  }

  const userId = session.user.id;
  const cardPmId =
    paymentMethods.find((p) => p.name.toLowerCase().includes('cartão'))?.id ?? null;

  const handleCreateTransaction = async (payload: Omit<Transaction, 'id' | 'isModified'>) => {
    const { error } = await supabase.from('transactions').insert({
      user_id: userId,
      date: payload.date,
      type: payload.type,
      category_id: payload.categoryId,
      description: payload.description,
      payment_method_id: payload.paymentMethodId,
      amount_cents: payload.amountCents,
      status: payload.status,
      kind: payload.kind,
      is_refund: payload.isRefund,
      source: payload.source,
      is_modified: false
    });
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleUpdateTransaction = async (id: string, payload: TransactionUpdatePayload) => {
    const { error } = await supabase
      .from('transactions')
      .update({
        date: payload.date,
        type: payload.type,
        category_id: payload.categoryId,
        description: payload.description,
        payment_method_id: payload.paymentMethodId,
        amount_cents: payload.amountCents,
        status: payload.status,
        kind: payload.kind,
        is_refund: payload.isRefund,
        is_modified: true,
        updated_at: new Date().toISOString()
      })
      .eq('id', id);
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleConfirmPredicted = async (id: string, adjustedAmountCents?: number) => {
    const patch: Record<string, unknown> = {
      status: 'realizado',
      updated_at: new Date().toISOString()
    };
    if (adjustedAmountCents !== undefined) {
      patch.amount_cents = adjustedAmountCents;
      patch.is_modified = true;
    }
    const { error } = await supabase.from('transactions').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleToggleStatus = async (tx: Transaction) => {
    const nextStatus = tx.status === 'realizado' ? 'previsto' : 'realizado';
    const { error } = await supabase
      .from('transactions')
      .update({
        status: nextStatus,
        is_modified: true,
        updated_at: new Date().toISOString()
      })
      .eq('id', tx.id);
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleBulkDelete = async (ids: string[]) => {
    if (ids.length === 0) return;
    const { error } = await supabase.from('transactions').delete().in('id', ids);
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleAddCategory = async (payload: CategoryPayload) => {
    const { error } = await supabase.from('categories').insert({
      user_id: userId,
      name: payload.name,
      default_type: payload.defaultType,
      color: payload.color,
      active: true
    });
    if (error) {
      if (error.code === '23505') {
        throw new Error(`Já existe uma categoria chamada "${payload.name}".`);
      }
      throw new Error(error.message);
    }
    await loadAllData();
  };

  const handleUpdateCategory = async (id: string, payload: CategoryPayload) => {
    const { error } = await supabase
      .from('categories')
      .update({
        name: payload.name,
        default_type: payload.defaultType,
        color: payload.color
      })
      .eq('id', id);
    if (error) {
      if (error.code === '23505') {
        throw new Error(`Já existe outra categoria chamada "${payload.name}".`);
      }
      throw new Error(error.message);
    }
    await loadAllData();
  };

  const handleDeleteCategory = async (id: string) => {
    const { error } = await supabase.from('categories').delete().eq('id', id);
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleRestoreDefaultCatalogs = async () => {
    const { error } = await supabase.rpc('seed_initial_catalogs');
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleAddCategoryRule = async (keyword: string, categoryId: string) => {
    const { error } = await supabase
      .from('category_rules')
      .insert({ user_id: userId, keyword, category_id: categoryId });
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleDeleteCategoryRule = async (id: string) => {
    const { error } = await supabase.from('category_rules').delete().eq('id', id);
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleCreateRule = async (rule: Omit<RecurringRule, 'id'>) => {
    const { error } = await supabase.from('recurring_rules').insert({
      user_id: userId,
      description: rule.description,
      type: rule.type,
      category_id: rule.categoryId,
      payment_method_id: rule.paymentMethodId,
      amount_cents: rule.amountCents,
      is_estimate: rule.isEstimate,
      frequency: rule.frequency,
      day_of_month: rule.dayOfMonth,
      month_of_year: rule.monthOfYear ?? null,
      start_date: rule.startDate,
      end_date: rule.endDate ?? null,
      active: rule.active
    });
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleUpdateRule = async (
    id: string,
    patch: RecurringRuleUpdatePayload,
    propagateFuture: boolean
  ) => {
    const { error } = await supabase
      .from('recurring_rules')
      .update({
        description: patch.description,
        type: patch.type,
        category_id: patch.categoryId,
        payment_method_id: patch.paymentMethodId,
        amount_cents: patch.amountCents,
        is_estimate: patch.isEstimate,
        frequency: patch.frequency,
        day_of_month: patch.dayOfMonth,
        month_of_year: patch.frequency === 'anual' ? (patch.monthOfYear ?? null) : null,
        updated_at: new Date().toISOString()
      })
      .eq('id', id);
    if (error) throw new Error(error.message);

    if (propagateFuture) {
      const todayISO = getLocalTodayISO();
      const safeToUpdate = RecurrenceEngine.findSafeFutureOccurrencesToUpdate(
        id,
        transactions,
        todayISO
      );
      if (safeToUpdate.length > 0) {
        const idsToUpdate = safeToUpdate.map((t) => t.id);
        const { error: occErr } = await supabase
          .from('transactions')
          .update({
            description: patch.description,
            type: patch.type,
            category_id: patch.categoryId,
            payment_method_id: patch.paymentMethodId,
            amount_cents: patch.amountCents,
            updated_at: new Date().toISOString()
          })
          .in('id', idsToUpdate);
        if (occErr) throw new Error(occErr.message);
      }
    }

    await loadAllData();
  };

  const handleDeleteRule = async (id: string, removeFuturePredicted: boolean) => {
    if (removeFuturePredicted) {
      const todayISO = getLocalTodayISO();
      await supabase
        .from('transactions')
        .delete()
        .eq('recurring_rule_id', id)
        .eq('status', 'previsto')
        .eq('is_modified', false)
        .gte('date', todayISO);
    }
    const { error } = await supabase.from('recurring_rules').delete().eq('id', id);
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleToggleRuleActive = async (rule: RecurringRule) => {
    const nextActive = !rule.active;
    const { error } = await supabase
      .from('recurring_rules')
      .update({ active: nextActive, updated_at: new Date().toISOString() })
      .eq('id', rule.id);
    if (error) throw new Error(error.message);
    if (!nextActive) {
      const todayISO = getLocalTodayISO();
      await supabase
        .from('transactions')
        .delete()
        .eq('recurring_rule_id', rule.id)
        .eq('status', 'previsto')
        .eq('is_modified', false)
        .gte('date', todayISO);
    }
    await loadAllData();
  };

  const handleCreateSuggestedRules = async () => {
    const todayISO = getLocalTodayISO();
    const housingCat = categories.find((c) => c.name.includes('Moradia'))?.id ?? null;
    const internetCat = categories.find((c) => c.name.includes('Internet'))?.id ?? null;
    const energyCat = categories.find((c) => c.name.includes('Energia'))?.id ?? null;

    const { error } = await supabase.from('recurring_rules').insert([
      {
        user_id: userId,
        description: 'Aluguel',
        type: 'Despesa Fixa',
        category_id: housingCat,
        payment_method_id: null,
        amount_cents: 180000,
        is_estimate: false,
        frequency: 'mensal',
        day_of_month: 5,
        start_date: todayISO,
        active: true
      },
      {
        user_id: userId,
        description: 'Internet / Celular',
        type: 'Despesa Fixa',
        category_id: internetCat,
        payment_method_id: null,
        amount_cents: 13000,
        is_estimate: false,
        frequency: 'mensal',
        day_of_month: 10,
        start_date: todayISO,
        active: true
      },
      {
        user_id: userId,
        description: 'Energia (estimado)',
        type: 'Despesa Fixa',
        category_id: energyCat,
        payment_method_id: null,
        amount_cents: 38000,
        is_estimate: true,
        frequency: 'mensal',
        day_of_month: 18,
        start_date: todayISO,
        active: true
      }
    ]);
    if (error) throw new Error(error.message);
    await loadAllData();
  };

  const handleConfirmImport = async (
    fileName: string,
    fileHash: string,
    parsed: ParsedStatementResult,
    editedItems: DraftTransaction[]
  ) => {
    const { data: batch, error: batchError } = await supabase
      .from('import_batches')
      .upsert(
        {
          user_id: userId,
          bank: parsed.bank,
          document_type: parsed.documentType,
          file_name: fileName,
          file_hash: fileHash,
          statement_ref: parsed.statementRef,
          declared_total_cents: parsed.declaredTotalCents,
          parsed_total_cents: parsed.parsedTotalCents,
          status: 'confirmed'
        },
        { onConflict: 'user_id,file_hash' }
      )
      .select('id')
      .single();

    if (batchError) {
      if (batchError.code === '42501') {
        throw new Error(
          'Permissão negada na tabela import_batches (erro 42501). Execute o script de permissões GRANT no SQL Editor do Supabase.'
        );
      }
      throw new Error(batchError.message);
    }

    for (const item of editedItems) {
      if (item.matchedPredictedId) {
        const { error: updErr } = await supabase
          .from('transactions')
          .update({
            status: 'realizado',
            date: item.date,
            description: item.description,
            type: item.type,
            amount_cents: item.amountCents,
            category_id: item.categoryId,
            import_batch_id: batch.id,
            is_modified: true,
            updated_at: new Date().toISOString()
          })
          .eq('id', item.matchedPredictedId);
        if (updErr) throw new Error(updErr.message);
      } else {
        const { error: insErr } = await supabase.from('transactions').upsert(
          {
            user_id: userId,
            date: item.date,
            type: item.type,
            category_id: item.categoryId,
            description: item.description,
            payment_method_id: item.paymentMethodId,
            amount_cents: item.amountCents,
            status: item.status,
            kind: item.kind,
            is_refund: item.isRefund,
            source: 'import',
            card_final: item.cardFinal,
            statement_ref: item.statementRef,
            installment_current: item.installmentCurrent,
            installment_total: item.installmentTotal,
            original_purchase_date: item.originalPurchaseDate,
            authorization_code: item.authorizationCode,
            external_key: item.externalKey,
            import_batch_id: batch.id,
            is_modified: false
          },
          { onConflict: 'user_id,external_key', ignoreDuplicates: true }
        );
        if (insErr) throw new Error(insErr.message);
      }
    }

    await loadAllData();
  };

  return (
    <Routes>
      <Route
        element={
          <LayoutShell
            onLogout={() => void supabase.auth.signOut()}
            onExportBackup={(fmt) => exportTransactionsBackup(transactions, categories, paymentMethods, fmt)}
          />
        }
      >
        <Route
          path="/"
          element={
            <HomePage
              transactions={transactions}
              categories={categories}
              recurringRules={recurringRules}
              onConfirmPredicted={handleConfirmPredicted}
            />
          }
        />
        <Route
          path="/lancamentos"
          element={
            <TransactionsPage
              transactions={transactions}
              categories={categories}
              paymentMethods={paymentMethods}
              onCreate={handleCreateTransaction}
              onUpdate={handleUpdateTransaction}
              onToggleStatus={handleToggleStatus}
              onBulkDelete={handleBulkDelete}
            />
          }
        />
        <Route
          path="/recorrencias"
          element={
            <RecurrencesPage
              rules={recurringRules}
              categories={categories}
              paymentMethods={paymentMethods}
              onCreateRule={handleCreateRule}
              onUpdateRule={handleUpdateRule}
              onDeleteRule={handleDeleteRule}
              onToggleRuleActive={handleToggleRuleActive}
              onCreateSuggestedRules={handleCreateSuggestedRules}
            />
          }
        />
        <Route
          path="/resumo"
          element={<SummaryMatrixPage transactions={transactions} categories={categories} />}
        />
        <Route
          path="/graficos"
          element={<ChartsPage transactions={transactions} categories={categories} />}
        />
        <Route
          path="/importar"
          element={
            <ImportPage
              categories={categories}
              categoryRules={categoryRules}
              existingTransactions={transactions}
              defaultCardPaymentMethodId={cardPmId}
              onConfirmImport={handleConfirmImport}
            />
          }
        />
        <Route
          path="/configuracoes"
          element={
            <SettingsPage
              categories={categories}
              transactions={transactions}
              recurringRules={recurringRules}
              paymentMethods={paymentMethods}
              categoryRules={categoryRules}
              onAddCategory={handleAddCategory}
              onUpdateCategory={handleUpdateCategory}
              onDeleteCategory={handleDeleteCategory}
              onRestoreDefaultCatalogs={handleRestoreDefaultCatalogs}
              onAddCategoryRule={handleAddCategoryRule}
              onDeleteCategoryRule={handleDeleteCategoryRule}
            />
          }
        />
      </Route>
    </Routes>
  );
}
