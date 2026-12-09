-- =========================================================
-- Toliso — finanças pessoais
-- Cole este arquivo inteiro no Supabase > SQL Editor > Run.
-- Pode rodar de novo sem problema (é idempotente).
-- =========================================================

-- ---------- Categorias ----------
create table if not exists public.categorias (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome        text not null check (char_length(nome) between 1 and 40),
  tipo        text not null check (tipo in ('despesa', 'receita')),
  cor         text not null default '#2F5BEA',
  created_at  timestamptz not null default now(),
  unique (user_id, nome, tipo)
);
create index if not exists categorias_user_idx on public.categorias (user_id);

-- ---------- Lançamentos (compras e recebimentos) ----------
create table if not exists public.lancamentos (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tipo             text not null check (tipo in ('despesa', 'receita')),
  descricao        text not null check (char_length(descricao) between 1 and 120),
  valor            numeric(12,2) not null check (valor > 0),
  data             date not null default current_date,
  categoria_id     uuid references public.categorias(id) on delete set null,
  forma_pagamento  text check (forma_pagamento in ('pix', 'credito', 'debito', 'dinheiro', 'boleto', 'transferencia', 'outro')),
  conta_id         uuid,
  created_at       timestamptz not null default now()
);
create index if not exists lancamentos_user_data_idx on public.lancamentos (user_id, data desc);
create index if not exists lancamentos_categoria_idx on public.lancamentos (categoria_id);

-- ---------- Contas planejadas (planejamento de pagamentos) ----------
create table if not exists public.contas_planejadas (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome            text not null check (char_length(nome) between 1 and 80),
  valor           numeric(12,2) not null check (valor > 0),
  vencimento      date not null,
  recorrencia     text not null default 'unica' check (recorrencia in ('unica', 'mensal', 'parcelada')),
  parcela_atual   int check (parcela_atual >= 1),
  parcelas_total  int check (parcelas_total >= 1),
  categoria_id    uuid references public.categorias(id) on delete set null,
  pago_em         date,
  lancamento_id   uuid references public.lancamentos(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists contas_user_venc_idx on public.contas_planejadas (user_id, vencimento);
create index if not exists contas_categoria_idx on public.contas_planejadas (categoria_id);
create index if not exists contas_lancamento_idx on public.contas_planejadas (lancamento_id);

do $$ begin
  alter table public.lancamentos
    add constraint lancamentos_conta_fk foreign key (conta_id)
    references public.contas_planejadas(id) on delete set null;
exception when duplicate_object then null; end $$;
create index if not exists lancamentos_conta_idx on public.lancamentos (conta_id);

-- ---------- Segurança: cada usuário vê só os próprios dados ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.categorias, public.lancamentos, public.contas_planejadas to authenticated;
revoke all on public.categorias, public.lancamentos, public.contas_planejadas from anon;

alter table public.categorias        enable row level security;
alter table public.lancamentos       enable row level security;
alter table public.contas_planejadas enable row level security;

do $$
declare t text;
begin
  foreach t in array array['categorias', 'lancamentos', 'contas_planejadas'] loop
    execute format('drop policy if exists "dono_select" on public.%I', t);
    execute format('drop policy if exists "dono_insert" on public.%I', t);
    execute format('drop policy if exists "dono_update" on public.%I', t);
    execute format('drop policy if exists "dono_delete" on public.%I', t);
    execute format('create policy "dono_select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "dono_insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "dono_update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "dono_delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- ---------- Categorias padrão para cada novo usuário ----------
create or replace function public.criar_categorias_padrao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.categorias (user_id, nome, tipo, cor) values
    (new.id, 'Alimentação', 'despesa', '#E0662B'),
    (new.id, 'Moradia',     'despesa', '#2F5BEA'),
    (new.id, 'Transporte',  'despesa', '#7C5CDB'),
    (new.id, 'Saúde',       'despesa', '#0E8A7A'),
    (new.id, 'Lazer',       'despesa', '#D14D8B'),
    (new.id, 'Contas',      'despesa', '#8A6D1F'),
    (new.id, 'Outros',      'despesa', '#6B7280'),
    (new.id, 'Salário',     'receita', '#0B6B5E'),
    (new.id, 'Freelance',   'receita', '#2F8F4E'),
    (new.id, 'Outros',      'receita', '#6B7280')
  on conflict do nothing;
  return new;
end $$;
revoke execute on function public.criar_categorias_padrao() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_categorias on auth.users;
create trigger on_auth_user_created_categorias
  after insert on auth.users
  for each row execute function public.criar_categorias_padrao();

-- Usuários que já existiam antes deste script também recebem as categorias
insert into public.categorias (user_id, nome, tipo, cor)
select u.id, c.nome, c.tipo, c.cor
from auth.users u
cross join (values
  ('Alimentação', 'despesa', '#E0662B'), ('Moradia', 'despesa', '#2F5BEA'),
  ('Transporte', 'despesa', '#7C5CDB'), ('Saúde', 'despesa', '#0E8A7A'),
  ('Lazer', 'despesa', '#D14D8B'), ('Contas', 'despesa', '#8A6D1F'),
  ('Outros', 'despesa', '#6B7280'), ('Salário', 'receita', '#0B6B5E'),
  ('Freelance', 'receita', '#2F8F4E'), ('Outros', 'receita', '#6B7280')
) as c(nome, tipo, cor)
on conflict do nothing;

-- ---------- Marcar conta como paga ----------
-- Cria o lançamento de despesa, marca a conta como paga e,
-- se for mensal ou parcelada, já agenda a próxima.
create or replace function public.pagar_conta(p_conta_id uuid, p_data date default current_date, p_forma text default 'pix')
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.contas_planejadas;
  novo_lanc uuid;
begin
  select * into c from public.contas_planejadas
   where id = p_conta_id and user_id = (select auth.uid())
   for update;
  if not found then
    raise exception 'Conta não encontrada';
  end if;
  if c.pago_em is not null then
    return c.lancamento_id;
  end if;

  insert into public.lancamentos (user_id, tipo, descricao, valor, data, categoria_id, forma_pagamento, conta_id)
  values (c.user_id, 'despesa',
          c.nome || case when c.recorrencia = 'parcelada' then format(' (%s/%s)', c.parcela_atual, c.parcelas_total) else '' end,
          c.valor, p_data, c.categoria_id, p_forma, c.id)
  returning id into novo_lanc;

  update public.contas_planejadas set pago_em = p_data, lancamento_id = novo_lanc where id = c.id;

  if c.recorrencia = 'mensal'
     or (c.recorrencia = 'parcelada' and coalesce(c.parcela_atual, 1) < coalesce(c.parcelas_total, 1)) then
    insert into public.contas_planejadas (user_id, nome, valor, vencimento, recorrencia, parcela_atual, parcelas_total, categoria_id)
    values (c.user_id, c.nome, c.valor, (c.vencimento + interval '1 month')::date, c.recorrencia,
            case when c.recorrencia = 'parcelada' then coalesce(c.parcela_atual, 1) + 1 end,
            c.parcelas_total, c.categoria_id);
  end if;

  return novo_lanc;
end $$;
revoke execute on function public.pagar_conta(uuid, date, text) from public, anon;
grant execute on function public.pagar_conta(uuid, date, text) to authenticated;

-- ---------- Desfazer pagamento ----------
create or replace function public.desfazer_pagamento(p_conta_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare c public.contas_planejadas;
begin
  select * into c from public.contas_planejadas
   where id = p_conta_id and user_id = (select auth.uid())
   for update;
  if not found or c.pago_em is null then return; end if;
  update public.contas_planejadas set pago_em = null, lancamento_id = null where id = c.id;
  if c.lancamento_id is not null then
    delete from public.lancamentos where id = c.lancamento_id;
  end if;
end $$;
revoke execute on function public.desfazer_pagamento(uuid) from public, anon;
grant execute on function public.desfazer_pagamento(uuid) to authenticated;

-- ---------- Importação de extrato e previsão de saldo (003) ----------

-- Identificador da linha do extrato (evita importar a mesma transação duas vezes)
alter table public.lancamentos add column if not exists importado_id text;
do $$ begin
  alter table public.lancamentos add constraint lancamentos_importado_unico unique (user_id, importado_id);
exception when duplicate_object or duplicate_table then null; end $$;

-- Contas planejadas agora podem ser despesa (a pagar) ou receita (a receber)
alter table public.contas_planejadas add column if not exists tipo text not null default 'despesa';
do $$ begin
  alter table public.contas_planejadas add constraint contas_tipo_valido check (tipo in ('despesa', 'receita'));
exception when duplicate_object then null; end $$;

-- Marcar pago/recebido: o lançamento criado segue o tipo da conta
create or replace function public.pagar_conta(p_conta_id uuid, p_data date default current_date, p_forma text default 'pix')
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.contas_planejadas;
  novo_lanc uuid;
begin
  select * into c from public.contas_planejadas
   where id = p_conta_id and user_id = (select auth.uid())
   for update;
  if not found then
    raise exception 'Conta não encontrada';
  end if;
  if c.pago_em is not null then
    return c.lancamento_id;
  end if;

  insert into public.lancamentos (user_id, tipo, descricao, valor, data, categoria_id, forma_pagamento, conta_id)
  values (c.user_id, c.tipo,
          c.nome || case when c.recorrencia = 'parcelada' then format(' (%s/%s)', c.parcela_atual, c.parcelas_total) else '' end,
          c.valor, p_data, c.categoria_id, p_forma, c.id)
  returning id into novo_lanc;

  update public.contas_planejadas set pago_em = p_data, lancamento_id = novo_lanc where id = c.id;

  if c.recorrencia = 'mensal'
     or (c.recorrencia = 'parcelada' and coalesce(c.parcela_atual, 1) < coalesce(c.parcelas_total, 1)) then
    insert into public.contas_planejadas (user_id, tipo, nome, valor, vencimento, recorrencia, parcela_atual, parcelas_total, categoria_id)
    values (c.user_id, c.tipo, c.nome, c.valor, (c.vencimento + interval '1 month')::date, c.recorrencia,
            case when c.recorrencia = 'parcelada' then coalesce(c.parcela_atual, 1) + 1 end,
            c.parcelas_total, c.categoria_id);
  end if;

  return novo_lanc;
end $$;
revoke execute on function public.pagar_conta(uuid, date, text) from public, anon;
grant execute on function public.pagar_conta(uuid, date, text) to authenticated;

-- Saldo acumulado de todos os lançamentos antes de uma data (para a previsão)
create or replace function public.saldo_ate(p_data date)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(case when tipo = 'receita' then valor else -valor end), 0)
  from public.lancamentos
  where user_id = (select auth.uid()) and data < p_data
$$;
revoke execute on function public.saldo_ate(date) from public, anon;
grant execute on function public.saldo_ate(date) to authenticated;

-- ---------- Parcelas da mesma compra (004) ----------

alter table public.lancamentos add column if not exists grupo_parcela text;
alter table public.lancamentos add column if not exists parcela_num int;
alter table public.lancamentos add column if not exists parcela_total int;
create index if not exists lancamentos_grupo_idx on public.lancamentos (user_id, grupo_parcela);

alter table public.contas_planejadas add column if not exists grupo_parcela text;
create index if not exists contas_grupo_idx on public.contas_planejadas (user_id, grupo_parcela);

-- Preenche o vínculo das parcelas que já existem (chave "parc:<loja>:<total>:<n>:<centavos>")
update public.lancamentos l
set grupo_parcela = 'parc:' || m[1] || ':' || m[2] || ':' || round(m[4]::numeric / 100),
    parcela_total = m[2]::int,
    parcela_num   = m[3]::int
from (select id, regexp_match(importado_id, '^parc:(.*):(\d+):(\d+):(\d+)$') as m from public.lancamentos) x
where x.id = l.id and x.m is not null and l.grupo_parcela is null;

-- Renomeia / recategoriza todas as parcelas de uma compra de uma vez
create or replace function public.atualizar_parcelas(p_grupo text, p_base text, p_categoria uuid, p_mudar_categoria boolean default true)
returns int
language sql
security invoker
set search_path = ''
as $$
  with u as (
    update public.lancamentos
       set descricao = left(p_base || ' - Parcela ' || parcela_num || '/' || parcela_total, 120),
           categoria_id = case when p_mudar_categoria then p_categoria else categoria_id end
     where user_id = (select auth.uid()) and grupo_parcela = p_grupo and parcela_num is not null
    returning 1
  )
  select count(*)::int from u
$$;
revoke execute on function public.atualizar_parcelas(text, text, uuid, boolean) from public, anon;
grant execute on function public.atualizar_parcelas(text, text, uuid, boolean) to authenticated;

-- Marcar pago: em contas parceladas criadas já com todas as parcelas, não duplica a próxima
create or replace function public.pagar_conta(p_conta_id uuid, p_data date default current_date, p_forma text default 'pix')
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.contas_planejadas;
  novo_lanc uuid;
begin
  select * into c from public.contas_planejadas
   where id = p_conta_id and user_id = (select auth.uid())
   for update;
  if not found then
    raise exception 'Conta não encontrada';
  end if;
  if c.pago_em is not null then
    return c.lancamento_id;
  end if;

  insert into public.lancamentos (user_id, tipo, descricao, valor, data, categoria_id, forma_pagamento, conta_id)
  values (c.user_id, c.tipo,
          c.nome || case when c.recorrencia = 'parcelada' then format(' (%s/%s)', c.parcela_atual, c.parcelas_total) else '' end,
          c.valor, p_data, c.categoria_id, p_forma, c.id)
  returning id into novo_lanc;

  update public.contas_planejadas set pago_em = p_data, lancamento_id = novo_lanc where id = c.id;

  if c.recorrencia = 'mensal'
     or (c.recorrencia = 'parcelada' and coalesce(c.parcela_atual, 1) < coalesce(c.parcelas_total, 1)
         and not exists (
           select 1 from public.contas_planejadas o
            where o.user_id = c.user_id and o.id <> c.id and o.recorrencia = 'parcelada'
              and o.parcela_atual = coalesce(c.parcela_atual, 1) + 1 and o.parcelas_total = c.parcelas_total
              and (o.grupo_parcela = c.grupo_parcela or (c.grupo_parcela is null and o.nome = c.nome))
         )) then
    insert into public.contas_planejadas (user_id, tipo, nome, valor, vencimento, recorrencia, parcela_atual, parcelas_total, categoria_id, grupo_parcela)
    values (c.user_id, c.tipo, c.nome, c.valor, (c.vencimento + interval '1 month')::date, c.recorrencia,
            case when c.recorrencia = 'parcelada' then coalesce(c.parcela_atual, 1) + 1 end,
            c.parcelas_total, c.categoria_id, c.grupo_parcela);
  end if;

  return novo_lanc;
end $$;
revoke execute on function public.pagar_conta(uuid, date, text) from public, anon;
grant execute on function public.pagar_conta(uuid, date, text) to authenticated;

-- Pede para a API recarregar a estrutura do banco
notify pgrst, 'reload schema';
