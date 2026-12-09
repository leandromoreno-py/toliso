import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fimMes, inicioMes, iso } from '../lib/format'
import { chaveParcela, normalizarDescricao, somarMeses } from '../lib/extrato'
import type { Categoria, ContaPlanejada, FormaPagamento, Lancamento, Recorrencia, Tipo } from '../lib/types'

export interface NovoLancamento {
  tipo: Tipo
  descricao: string
  valor: number
  data: string
  categoria_id: string | null
  forma_pagamento: FormaPagamento
}

export interface NovaConta {
  /** parcelada: começa nesta parcela (compra já em andamento) */
  parcela_inicial?: number
  /** parcelada: 'contas' = uma conta por mês para marcar paga; 'cartao' = lançamentos programados automáticos */
  modo_parcela?: 'contas' | 'cartao'
  tipo: Tipo
  nome: string
  valor: number
  vencimento: string
  recorrencia: Recorrencia
  parcelas_total: number | null
  categoria_id: string | null
}

const num = <T extends { valor: number | string }>(r: T): T => ({ ...r, valor: Number(r.valor) })

export function useFinancas(mes: Date) {
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([])
  const [contas, setContas] = useState<ContaPlanejada[]>([])
  const [saldoAnterior, setSaldoAnterior] = useState(0)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const ini = iso(inicioMes(mes))
  const fim = iso(fimMes(mes))

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    const [cat, lan, con, ant] = await Promise.all([
      supabase.from('categorias').select('id, nome, tipo, cor').order('nome'),
      supabase.from('lancamentos')
        .select('id, tipo, descricao, valor, data, categoria_id, forma_pagamento, conta_id, importado_id, grupo_parcela, parcela_num, parcela_total')
        .gte('data', ini).lte('data', fim)
        .order('data', { ascending: false }).order('created_at', { ascending: false }),
      // contas do mês + contas antigas ainda não pagas (atrasadas)
      supabase.from('contas_planejadas')
        .select('id, tipo, nome, valor, vencimento, recorrencia, parcela_atual, parcelas_total, categoria_id, pago_em, lancamento_id, grupo_parcela')
        .lte('vencimento', fim)
        .or(`vencimento.gte.${ini},pago_em.is.null`)
        .order('vencimento'),
      supabase.rpc('saldo_ate', { p_data: ini }),
    ])
    const falha = cat.error ?? lan.error ?? con.error ?? ant.error
    if (falha) setErro(falha.message)
    setCategorias((cat.data ?? []) as Categoria[])
    setLancamentos((lan.data ?? []).map(num) as Lancamento[])
    setContas((con.data ?? []).map(num) as ContaPlanejada[])
    setSaldoAnterior(Number(ant.data ?? 0))
    setCarregando(false)
  }, [ini, fim])

  useEffect(() => { void carregar() }, [carregar])

  const executar = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p
    if (error) { setErro(traduzirErro(error.message)); return false }
    await carregar()
    return true
  }

  /** Cria a categoria no banco. Devolve o id criado ou a mensagem de erro. */
  async function adicionarCategoria(n: { nome: string; tipo: Tipo; cor: string }): Promise<ResultadoCategoria> {
    const { data: u } = await supabase.auth.getUser()
    if (!u.user) return { erro: 'Sua sessão expirou. Entre de novo.' }
    const { data, error } = await supabase.from('categorias')
      .insert({ ...n, user_id: u.user.id })
      .select('id, nome, tipo, cor').single()
    if (error || !data) return { erro: traduzirErro(error?.message ?? 'Não foi possível salvar.') }
    setCategorias((cs) => [...cs.filter((c) => c.id !== data.id), data as Categoria].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')))
    return { id: (data as Categoria).id }
  }

  /** Grava as linhas do extrato. Linhas já importadas antes são ignoradas pelo banco. */
  async function importarLancamentos(linhas: (NovoLancamento & { importado_id: string; grupo_parcela?: string | null; parcela_num?: number | null; parcela_total?: number | null })[]): Promise<{ gravadas: number; erro?: string }> {
    const { data: u } = await supabase.auth.getUser()
    if (!u.user) return { gravadas: 0, erro: 'Sua sessão expirou. Entre de novo.' }
    let gravadas = 0
    for (let i = 0; i < linhas.length; i += 400) {
      const lote = linhas.slice(i, i + 400).map((l) => ({ ...l, user_id: u.user!.id }))
      const { data, error } = await supabase.from('lancamentos')
        .upsert(lote, { onConflict: 'user_id,importado_id', ignoreDuplicates: true }).select('id')
      if (error) { await carregar(); return { gravadas, erro: traduzirErro(error.message) } }
      gravadas += data?.length ?? 0
    }
    await carregar()
    return { gravadas }
  }

  /** Quais chaves de extrato já foram importadas antes. */
  async function chavesJaImportadas(chaves: string[]): Promise<Set<string>> {
    const achadas = new Set<string>()
    for (let i = 0; i < chaves.length; i += 150) {
      const { data } = await supabase.from('lancamentos').select('importado_id').in('importado_id', chaves.slice(i, i + 150))
      data?.forEach((r) => r.importado_id && achadas.add(r.importado_id))
    }
    return achadas
  }

  /** Lançamentos já cadastrados num período + chaves de parcelas: para reconhecer repetidos na importação. */
  async function dadosConferencia(ini: string, fim: string) {
    const [per, parc] = await Promise.all([
      supabase.from('lancamentos').select('id, data, valor, tipo, descricao, importado_id, grupo_parcela, parcela_num').gte('data', ini).lte('data', fim).limit(5000),
      supabase.from('lancamentos').select('importado_id').like('importado_id', 'parc:%').limit(10000),
    ])
    return {
      existentes: (per.data ?? []).map((r) => ({ ...r, valor: Number(r.valor) })) as { id: string; data: string; valor: number; tipo: Tipo; descricao: string; importado_id: string | null; grupo_parcela: string | null; parcela_num: number | null }[],
      chavesParcelas: new Set((parc.data ?? []).map((r) => r.importado_id as string)),
    }
  }

  /** Últimas categorias usadas por descrição — para sugerir na importação. */
  async function historicoCategorias(): Promise<Map<string, string>> {
    const { data } = await supabase.from('lancamentos').select('tipo, descricao, categoria_id')
      .not('categoria_id', 'is', null).order('data', { ascending: false }).limit(1000)
    const m = new Map<string, string>()
    data?.forEach((r) => {
      const k = `${r.tipo}:${normalizarDescricao(r.descricao)}`
      if (!m.has(k)) m.set(k, r.categoria_id as string)
    })
    return m
  }

  /** Exclui vários lançamentos de uma vez. */
  async function excluirLancamentos(ids: string[]) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from('lancamentos').delete().in('id', ids.slice(i, i + 200))
      if (error) { setErro(traduzirErro(error.message)); await carregar(); return false }
    }
    await carregar()
    return true
  }

  /** Cria as parcelas futuras que faltam e dá a cada parcela existente a chave de parcela (para casar com as próximas faturas). */
  async function programarParcelas(itens: { atualizarId?: string; chaveAtual?: string; vinculo?: { grupo_parcela: string; parcela_num: number; parcela_total: number }; novas: { tipo: Tipo; descricao: string; valor: number; data: string; categoria_id: string | null; forma_pagamento: FormaPagamento; importado_id: string; grupo_parcela: string; parcela_num: number; parcela_total: number }[] }[]) {
    const { data: u } = await supabase.auth.getUser()
    if (!u.user) return { criadas: 0, erro: 'Sua sessão expirou. Entre de novo.' }
    for (const it of itens) {
      if (it.atualizarId && (it.chaveAtual || it.vinculo)) {
        await supabase.from('lancamentos').update({ ...(it.chaveAtual ? { importado_id: it.chaveAtual } : {}), ...(it.vinculo ?? {}) }).eq('id', it.atualizarId)
      }
    }
    const novas = itens.flatMap((i) => i.novas).map((n) => ({ ...n, user_id: u.user!.id }))
    let criadas = 0
    for (let i = 0; i < novas.length; i += 400) {
      const { data, error } = await supabase.from('lancamentos')
        .upsert(novas.slice(i, i + 400), { onConflict: 'user_id,importado_id', ignoreDuplicates: true }).select('id')
      if (error) { await carregar(); return { criadas, erro: traduzirErro(error.message) } }
      criadas += data?.length ?? 0
    }
    await carregar()
    return { criadas }
  }

  return {
    excluirLancamentos, programarParcelas,
    atualizarLancamento: (id: string, m: Partial<Pick<Lancamento, 'descricao' | 'categoria_id' | 'valor' | 'data'>>) =>
      executar(supabase.from('lancamentos').update(m).eq('id', id)),
    categorizarLancamentos: (ids: string[], categoria_id: string | null) =>
      executar(supabase.from('lancamentos').update({ categoria_id }).in('id', ids)),
    saldoAnterior, importarLancamentos, chavesJaImportadas, historicoCategorias, dadosConferencia, contasTodas: contas,
    adicionarCategoria,
    atualizarCategoria: (id: string, mudancas: Partial<Pick<Categoria, 'nome' | 'cor'>>) =>
      executar(supabase.from('categorias').update(mudancas).eq('id', id)),
    excluirCategoria: (id: string) => executar(supabase.from('categorias').delete().eq('id', id)),
    categorias, lancamentos, contas, carregando, erro, limparErro: () => setErro(null), recarregar: carregar,
    adicionarLancamento: (n: NovoLancamento) => executar(supabase.from('lancamentos').insert(n)),
    excluirLancamento: (id: string) => executar(supabase.from('lancamentos').delete().eq('id', id)),
    adicionarConta: async (n: NovaConta) => {
      const { parcela_inicial, modo_parcela, ...conta } = n
      if (conta.recorrencia !== 'parcelada' || !conta.parcelas_total) {
        return executar(supabase.from('contas_planejadas').insert({ ...conta, parcela_atual: null, parcelas_total: null }))
      }
      // parcelada: cria todas as parcelas restantes de uma vez, uma por mês
      const total = conta.parcelas_total
      const k = Math.min(Math.max(1, parcela_inicial ?? 1), total)
      const grupo = `conta:${crypto.randomUUID()}`
      const meses = Array.from({ length: total - k + 1 }, (_, i) => k + i)
      if (modo_parcela === 'cartao') {
        const p = { base: conta.nome, atual: k, total }
        return executar(supabase.from('lancamentos').insert(meses.map((num) => ({
          tipo: conta.tipo, descricao: `${conta.nome} - Parcela ${num}/${total}`.slice(0, 120), valor: conta.valor,
          data: somarMeses(conta.vencimento, num - k), categoria_id: conta.categoria_id, forma_pagamento: 'credito',
          importado_id: chaveParcela(p, num, conta.valor), grupo_parcela: grupo, parcela_num: num, parcela_total: total,
        }))))
      }
      return executar(supabase.from('contas_planejadas').insert(meses.map((num) => ({
        ...conta, vencimento: somarMeses(conta.vencimento, num - k), parcela_atual: num, parcelas_total: total, grupo_parcela: grupo,
      }))))
    },
    /** Muda nome e categoria de todas as parcelas da mesma compra. */
    atualizarParcelas: async (grupo: string, base: string, categoria_id: string | null) => {
      const { error } = await supabase.rpc('atualizar_parcelas', { p_grupo: grupo, p_base: base, p_categoria: categoria_id, p_mudar_categoria: true })
      if (error) { setErro(traduzirErro(error.message)); return false }
      await carregar()
      return true
    },
    excluirConta: (id: string) => executar(supabase.from('contas_planejadas').delete().eq('id', id)),
    pagarConta: (id: string) => executar(supabase.rpc('pagar_conta', { p_conta_id: id })),
    desfazerPagamento: (id: string) => executar(supabase.rpc('desfazer_pagamento', { p_conta_id: id })),
  }
}

export type Financas = ReturnType<typeof useFinancas>
export type ResultadoCategoria = { id: string; erro?: undefined } | { id?: undefined; erro: string }
export type CriarCategoria = (n: { nome: string; tipo: Tipo; cor: string }) => Promise<ResultadoCategoria>

function traduzirErro(m: string) {
  if (/duplicate key|unique/i.test(m)) return 'Já existe uma categoria com esse nome.'
  if (/permission denied|42501/i.test(m)) return 'O banco recusou a gravação (permissão). Rode de novo o arquivo supabase/schema.sql no SQL Editor do Supabase.'
  if (/row-level security/i.test(m)) return 'O banco recusou a gravação (regra de acesso). Rode de novo o arquivo supabase/schema.sql no SQL Editor.'
  if (/relation .* does not exist|schema cache/i.test(m)) return 'A tabela ainda não existe no banco. Rode o arquivo supabase/schema.sql no SQL Editor do Supabase.'
  if (/check constraint.*nome/i.test(m)) return 'O nome precisa ter entre 1 e 40 caracteres.'
  return m
}
