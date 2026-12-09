import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fimMes, inicioMes, iso } from '../lib/format'
import { normalizarDescricao } from '../lib/extrato'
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
        .select('id, tipo, descricao, valor, data, categoria_id, forma_pagamento, conta_id')
        .gte('data', ini).lte('data', fim)
        .order('data', { ascending: false }).order('created_at', { ascending: false }),
      // contas do mês + contas antigas ainda não pagas (atrasadas)
      supabase.from('contas_planejadas')
        .select('id, tipo, nome, valor, vencimento, recorrencia, parcela_atual, parcelas_total, categoria_id, pago_em, lancamento_id')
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
  async function importarLancamentos(linhas: (NovoLancamento & { importado_id: string })[]): Promise<{ gravadas: number; erro?: string }> {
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
      supabase.from('lancamentos').select('id, data, valor, tipo, descricao, importado_id').gte('data', ini).lte('data', fim).limit(5000),
      supabase.from('lancamentos').select('importado_id').like('importado_id', 'parc:%').limit(10000),
    ])
    return {
      existentes: (per.data ?? []).map((r) => ({ ...r, valor: Number(r.valor) })) as { id: string; data: string; valor: number; tipo: Tipo; descricao: string; importado_id: string | null }[],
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

  return {
    saldoAnterior, importarLancamentos, chavesJaImportadas, historicoCategorias, dadosConferencia, contasTodas: contas,
    adicionarCategoria,
    atualizarCategoria: (id: string, mudancas: Partial<Pick<Categoria, 'nome' | 'cor'>>) =>
      executar(supabase.from('categorias').update(mudancas).eq('id', id)),
    excluirCategoria: (id: string) => executar(supabase.from('categorias').delete().eq('id', id)),
    categorias, lancamentos, contas, carregando, erro, limparErro: () => setErro(null), recarregar: carregar,
    adicionarLancamento: (n: NovoLancamento) => executar(supabase.from('lancamentos').insert(n)),
    excluirLancamento: (id: string) => executar(supabase.from('lancamentos').delete().eq('id', id)),
    adicionarConta: (n: NovaConta) => executar(supabase.from('contas_planejadas').insert({
      ...n,
      parcela_atual: n.recorrencia === 'parcelada' ? 1 : null,
      parcelas_total: n.recorrencia === 'parcelada' ? n.parcelas_total : null,
    })),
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
