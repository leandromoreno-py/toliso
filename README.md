# Toliso — Minhas finanças

App de finanças pessoais: gasto diário em gráfico, lançamento de compras e recebimentos,
importação de extrato bancário (OFX/CSV), previsão de saldo e planejamento de contas a pagar e a receber. Funciona no computador e no celular, com modo noturno.

Feito com React + Vite, Recharts e Supabase (login e banco de dados).

## Configuração (uma vez só)

1. **Banco de dados** — no painel do Supabase, abra **SQL Editor**, cole todo o conteúdo de
   [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**. (Ele já inclui as atualizações
   `002`, `003` e `004`; esses arquivos separados servem só para bancos criados antes delas.)
2. **Login** — em **Authentication → URL Configuration**, coloque em *Site URL*
   o endereço do site (ex.: `https://toliso-kappa.vercel.app/`) e adicione o mesmo em *Redirect URLs*
   (e `http://localhost:5173/` para testar no computador).
3. **GitHub Pages** — no repositório, vá em **Settings → Pages → Source** e escolha **GitHub Actions**.
   Cada `git push` na branch `main` publica o site automaticamente.

## Rodar no computador

```bash
npm install
npm run dev
```

Abra o endereço que aparecer (ex.: `http://localhost:5173/`).

As variáveis ficam em `.env`. A chave usada é a **publicável** (`sb_publishable_…`), feita para
ficar no navegador; quem protege os dados são as regras de acesso (RLS) do banco — cada usuário
só enxerga os próprios lançamentos. **Nunca** coloque a chave `service_role`/secreta aqui.

## Estrutura

```
supabase/schema.sql        tabelas, regras de acesso e funções (pagar_conta, desfazer_pagamento)
src/hooks/useFinancas.ts   leitura e gravação no Supabase
src/lib/extrato.ts         leitor de extratos OFX/CSV e sugestão de categoria
src/hooks/usePreferencias  tema claro/escuro e layout computador/celular (salvos no navegador)
src/components/            telas: Cabeçalho, Resumo, Gráficos, Lançamentos, Planejamento, Login
src/estilos.css            cores dos dois temas e layouts
```
