-- =========================================================
-- 003 — Importação de extrato e previsão de saldo
-- Pode rodar mais de uma vez.
-- =========================================================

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

notify pgrst, 'reload schema';
