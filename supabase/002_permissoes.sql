-- =========================================================
-- Correção: permite ao app gravar e ler as próprias categorias,
-- lançamentos e contas. Projetos novos do Supabase podem não
-- liberar tabelas novas automaticamente para o app.
-- Cole no Supabase > SQL Editor > Run. Pode rodar mais de uma vez.
-- =========================================================

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.categorias        to authenticated;
grant select, insert, update, delete on public.lancamentos       to authenticated;
grant select, insert, update, delete on public.contas_planejadas to authenticated;
revoke all on public.categorias, public.lancamentos, public.contas_planejadas from anon;

-- Garante que a regra de acesso (RLS) está ligada e correta
alter table public.categorias enable row level security;
drop policy if exists "dono_select" on public.categorias;
drop policy if exists "dono_insert" on public.categorias;
drop policy if exists "dono_update" on public.categorias;
drop policy if exists "dono_delete" on public.categorias;
create policy "dono_select" on public.categorias for select to authenticated using ((select auth.uid()) = user_id);
create policy "dono_insert" on public.categorias for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dono_update" on public.categorias for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dono_delete" on public.categorias for delete to authenticated using ((select auth.uid()) = user_id);

-- Pede para a API recarregar a estrutura do banco
notify pgrst, 'reload schema';

-- Conferência: deve listar suas categorias (rode logado no painel, mostra todas)
select nome, tipo, cor, created_at from public.categorias order by created_at desc limit 20;
