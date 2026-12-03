-- Extensões
create extension if not exists "pgcrypto";

-- Enums
create type transaction_type as enum (
  'Entrada',
  'Despesa Fixa',
  'Despesa Variável',
  'Investimento / Aporte'
);

create type transaction_status as enum ('realizado', 'previsto', 'ignorado');
create type transaction_kind as enum ('transaction', 'transfer');
create type transaction_source as enum ('manual', 'import', 'recurrence');
create type recurrence_frequency as enum ('mensal', 'anual');

-- Categorias
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  default_type transaction_type not null,
  color text not null default '#64748b',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- Formas de Pagamento
create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- Cartões
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  bank text not null,
  last4 text not null check (char_length(last4) = 4),
  closing_day int not null check (closing_day between 1 and 31),
  due_day int not null check (due_day between 1 and 31),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, bank, last4)
);

-- Regras de Categorização (palavra-chave -> categoria)
create table public.category_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  keyword text not null,
  category_id uuid not null references public.categories(id) on delete cascade,
  override_type transaction_type,
  priority int not null default 100,
  created_at timestamptz not null default now()
);

-- Lotes de Importação
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bank text not null,
  document_type text not null,
  file_name text not null,
  file_hash text not null,
  statement_ref text,
  declared_total_cents bigint not null default 0,
  parsed_total_cents bigint not null default 0,
  status text not null default 'confirmed' check (status in ('confirmed', 'reverted')),
  created_at timestamptz not null default now(),
  unique (user_id, file_hash)
);

-- Regras de Recorrência
create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  description text not null,
  type transaction_type not null,
  category_id uuid references public.categories(id) on delete set null,
  payment_method_id uuid references public.payment_methods(id) on delete set null,
  amount_cents bigint not null check (amount_cents > 0),
  is_estimate boolean not null default false,
  frequency recurrence_frequency not null default 'mensal',
  day_of_month int not null check (day_of_month between 1 and 31),
  month_of_year int check (month_of_year between 1 and 12),
  start_date date not null,
  end_date date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint annual_requires_month check (
    (frequency = 'mensal' and month_of_year is null) or
    (frequency = 'anual' and month_of_year is not null)
  )
);

-- Lançamentos
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  type transaction_type not null,
  category_id uuid references public.categories(id) on delete set null,
  description text not null,
  payment_method_id uuid references public.payment_methods(id) on delete set null,
  amount_cents bigint not null check (amount_cents > 0),
  status transaction_status not null default 'realizado',
  kind transaction_kind not null default 'transaction',
  is_refund boolean not null default false,
  source transaction_source not null default 'manual',
  card_final text,
  statement_ref text,
  installment_current int,
  installment_total int,
  original_purchase_date date,
  authorization_code text,
  external_key text,
  import_batch_id uuid references public.import_batches(id) on delete cascade,
  recurring_rule_id uuid references public.recurring_rules(id) on delete set null,
  recurrence_month text,
  is_modified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, external_key),
  unique (user_id, recurring_rule_id, recurrence_month)
);

create index idx_transactions_user_date on public.transactions (user_id, date desc);
create index idx_transactions_user_status on public.transactions (user_id, status);
create index idx_transactions_batch on public.transactions (import_batch_id);

-- RLS em todas as tabelas
alter table public.categories enable row level security;
alter table public.payment_methods enable row level security;
alter table public.cards enable row level security;
alter table public.category_rules enable row level security;
alter table public.import_batches enable row level security;
alter table public.recurring_rules enable row level security;
alter table public.transactions enable row level security;

create policy "owner_categories" on public.categories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_payment_methods" on public.payment_methods for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_cards" on public.cards for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_category_rules" on public.category_rules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_import_batches" on public.import_batches for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_recurring_rules" on public.recurring_rules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_transactions" on public.transactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Função idempotente para gerar ocorrências de recorrência até 12 meses à frente
create or replace function public.generate_recurring_occurrences(p_months_ahead int default 12)
returns int
language plpgsql
security invoker
as $$
declare
  v_user_id uuid := auth.uid();
  v_rule record;
  v_month_offset int;
  v_base_month date;
  v_last_day int;
  v_target_day int;
  v_occ_date date;
  v_rec_month text;
  v_inserted int := 0;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  for v_rule in
    select * from public.recurring_rules
    where user_id = v_user_id and active = true
  loop
    for v_month_offset in 0..p_months_ahead loop
      v_base_month := (date_trunc('month', current_date) + (v_month_offset || ' months')::interval)::date;

      if v_rule.frequency = 'anual' and extract(month from v_base_month)::int <> v_rule.month_of_year then
        continue;
      end if;

      v_last_day := extract(day from (date_trunc('month', v_base_month) + interval '1 month - 1 day'))::int;
      v_target_day := least(v_rule.day_of_month, v_last_day);
      v_occ_date := make_date(
        extract(year from v_base_month)::int,
        extract(month from v_base_month)::int,
        v_target_day
      );

      if v_occ_date < v_rule.start_date then
        continue;
      end if;

      if v_rule.end_date is not null and v_occ_date > v_rule.end_date then
        continue;
      end if;

      v_rec_month := to_char(v_occ_date, 'YYYY-MM');

      insert into public.transactions (
        user_id, date, type, category_id, description, payment_method_id,
        amount_cents, status, kind, is_refund, source,
        recurring_rule_id, recurrence_month, is_modified
      ) values (
        v_user_id, v_occ_date, v_rule.type, v_rule.category_id, v_rule.description, v_rule.payment_method_id,
        v_rule.amount_cents, 'previsto', 'transaction', false, 'recurrence',
        v_rule.id, v_rec_month, false
      )
      on conflict (user_id, recurring_rule_id, recurrence_month) do nothing;

      if found then
        v_inserted := v_inserted + 1;
      end if;
    end loop;
  end loop;

  return v_inserted;
end;
$$;

-- Seed idempotente inicial (categorias e formas de pagamento da planilha)
create or replace function public.seed_initial_catalogs()
returns void
language plpgsql
security invoker
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.categories (user_id, name, default_type, color) values
    (v_user_id, 'Salário', 'Entrada', '#10b981'),
    (v_user_id, 'Renda Extra / Bônus', 'Entrada', '#059669'),
    (v_user_id, 'Vale Alimentação / Refeição', 'Entrada', '#34d399'),
    (v_user_id, 'Moradia / Aluguel', 'Despesa Fixa', '#3b82f6'),
    (v_user_id, 'Energia / Água / Gás', 'Despesa Fixa', '#0ea5e9'),
    (v_user_id, 'Internet / Celular', 'Despesa Fixa', '#6366f1'),
    (v_user_id, 'Assinaturas', 'Despesa Fixa', '#8b5cf6'),
    (v_user_id, 'Seguro / Impostos', 'Despesa Fixa', '#64748b'),
    (v_user_id, 'Educação', 'Despesa Fixa', '#0284c7'),
    (v_user_id, 'Supermercado', 'Despesa Variável', '#f59e0b'),
    (v_user_id, 'Alimentação / Delivery', 'Despesa Variável', '#f97316'),
    (v_user_id, 'Transporte / Combustível', 'Despesa Variável', '#eab308'),
    (v_user_id, 'Saúde / Farmácia', 'Despesa Variável', '#ef4444'),
    (v_user_id, 'Vestuário / Compras', 'Despesa Variável', '#ec4899'),
    (v_user_id, 'Casa / Decoração', 'Despesa Variável', '#a855f7'),
    (v_user_id, 'Lazer / Viagens', 'Despesa Variável', '#14b8a6'),
    (v_user_id, 'Cuidados Pessoais', 'Despesa Variável', '#f43f5e'),
    (v_user_id, 'Outros', 'Despesa Variável', '#94a3b8'),
    (v_user_id, 'Aporte / Reserva', 'Investimento / Aporte', '#0f766e')
  on conflict (user_id, name) do nothing;

  insert into public.payment_methods (user_id, name) values
    (v_user_id, 'Cartão de Crédito'),
    (v_user_id, 'Pix'),
    (v_user_id, 'Débito Automático'),
    (v_user_id, 'Débito em Conta'),
    (v_user_id, 'Boleto'),
    (v_user_id, 'Vale Alimentação / Refeição'),
    (v_user_id, 'Transferência')
  on conflict (user_id, name) do nothing;
end;
$$;

-- Permissões explícitas para roles do Supabase (evita erro 42501 quando tabelas são criadas via SQL Editor)
grant usage on schema public to authenticated, anon;
grant select, insert, update, delete on table
  public.categories,
  public.payment_methods,
  public.cards,
  public.category_rules,
  public.import_batches,
  public.recurring_rules,
  public.transactions
to authenticated;
grant execute on function public.generate_recurring_occurrences(int) to authenticated;
grant execute on function public.seed_initial_catalogs() to authenticated;
