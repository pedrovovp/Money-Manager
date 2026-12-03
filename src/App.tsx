import { useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Session } from '@supabase/supabase-js';
import { supabase } from '@/infrastructure/supabase/client';
import {
  Category,
  CategoryRule,
  DraftTransaction,
  PaymentMethod,
  RecurringRule,
  Transaction
} from '@/domain/entities/Transaction';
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

  const loadAllData = async () => {
    if (!session?.user) return;
    await supabase.rpc('seed_initial_catalogs');
    await supabase.rpc('generate_recurring_occurrences', { p_months_ahead: 12 });

    const [catsRes, pmsRes, rulesRes, recRes, txsRes] = await Promise.all([
      supabase.from('categories').select('*').order('name'),
      supabase.from('payment_methods').select('*').order('name'),
      supabase.from('category_rules').select('*').order('priority'),
      supabase.from('recurring_rules').select('*').order('description'),
      supabase.from('transactions').select('*').order('date', { ascending: false })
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
    if (txsRes.data) {
      setTransactions(
        txsRes.data.map((t) => ({
          id: t.id,
          date: t.date,
          type: t.type,
          categoryId: t.category_id,
          description: t.description,
          paymentMethodId: t.payment_method_id,
          amountCents: Number(t.amount_cents),
          status: t.status,
          kind: t.kind,
          isRefund: t.is_refund,
          source: t.source,
          cardFinal: t.card_final,
          statementRef: t.statement_ref,
          installmentCurrent: t.installment_current,
          installmentTotal: t.installment_total,
          originalPurchaseDate: t.original_purchase_date,
          authorizationCode: t.authorization_code,
          externalKey: t.external_key,
          importBatchId: t.import_batch_id,
          recurringRuleId: t.recurring_rule_id,
          recurrenceMonth: t.recurrence_month,
          isModified: t.is_modified
        }))
      );
    }
  };

  useEffect(() => {
    if (session?.user) {
      void loadAllData();
    }
  }, [session?.user?.id]);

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
    if (error) throw error;
    await loadAllData();
  };

  const handleConfirmPredicted = async (id: string, adjustedAmountCents?: number) => {
    const patch: Record<string, unknown> = { status: 'realizado' };
    if (adjustedAmountCents !== undefined) {
      patch.amount_cents = adjustedAmountCents;
      patch.is_modified = true;
    }
    const { error } = await supabase.from('transactions').update(patch).eq('id', id);
    if (error) throw error;
    await loadAllData();
  };

  const handleToggleStatus = async (tx: Transaction) => {
    const nextStatus = tx.status === 'realizado' ? 'previsto' : 'realizado';
    const { error } = await supabase
      .from('transactions')
      .update({ status: nextStatus, is_modified: true })
      .eq('id', tx.id);
    if (error) throw error;
    await loadAllData();
  };

  const handleBulkDelete = async (ids: string[]) => {
    const { error } = await supabase.from('transactions').delete().in('id', ids);
    if (error) throw error;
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
    if (error) throw error;
    await loadAllData();
  };

  const handleToggleRuleActive = async (rule: RecurringRule) => {
    const nextActive = !rule.active;
    const { error } = await supabase
      .from('recurring_rules')
      .update({ active: nextActive })
      .eq('id', rule.id);
    if (error) throw error;
    if (!nextActive) {
      const todayISO = new Date().toISOString().slice(0, 10);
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
    const todayISO = new Date().toISOString().slice(0, 10);
    const housingCat = categories.find((c) => c.name.includes('Moradia'))?.id ?? null;
    const internetCat = categories.find((c) => c.name.includes('Internet'))?.id ?? null;
    const energyCat = categories.find((c) => c.name.includes('Energia'))?.id ?? null;

    await supabase.from('recurring_rules').insert([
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
      throw batchError;
    }

    for (const item of editedItems) {
      if (item.matchedPredictedId) {
        const { error: updErr } = await supabase
          .from('transactions')
          .update({
            status: 'realizado',
            date: item.date,
            amount_cents: item.amountCents,
            category_id: item.categoryId,
            import_batch_id: batch.id,
            is_modified: true
          })
          .eq('id', item.matchedPredictedId);
        if (updErr) throw updErr;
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
        if (insErr) throw insErr;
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
              paymentMethods={paymentMethods}
              categoryRules={categoryRules}
              onAddCategory={async (name, defaultType) => {
                await supabase
                  .from('categories')
                  .insert({ user_id: userId, name, default_type: defaultType });
                await loadAllData();
              }}
              onAddCategoryRule={async (keyword, categoryId) => {
                await supabase
                  .from('category_rules')
                  .insert({ user_id: userId, keyword, category_id: categoryId });
                await loadAllData();
              }}
            />
          }
        />
      </Route>
    </Routes>
  );
}
