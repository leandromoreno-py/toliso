-- =========================================================
-- 004 — Vincula as parcelas de uma mesma compra
-- (editar uma parcela atualiza as outras; parcelados no planejamento)
-- Pode rodar mais de uma vez.
-- =========================================================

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

notify pgrst, 'reload schema';
