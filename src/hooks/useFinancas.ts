import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fimMes, inicioMes, iso } from '../lib/format'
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
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const ini = iso(inicioMes(mes))
  const fim = iso(fimMes(mes))

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    const [cat, lan, con] = await Promise.all([
      supabase.from('categorias').select('id, nome, tipo, cor').order('nome'),
      supabase.from('lancamentos')
        .select('id, tipo, descricao, valor, data, categoria_id, forma_pagamento, conta_id')
        .gte('data', ini).lte('data', fim)
        .order('data', { ascending: false }).order('created_at', { ascending: false }),
      // contas do mês + contas antigas ainda não pagas (atrasadas)
      supabase.from('contas_planejadas')
        .select('id, nome, valor, vencimento, recorrencia, parcela_atual, parcelas_total, categoria_id, pago_em, lancamento_id')
        .lte('vencimento', fim)
        .or(`vencimento.gte.${ini},pago_em.is.null`)
        .order('vencimento'),
    ])
    const falha = cat.error ?? lan.error ?? con.error
    if (falha) setErro(falha.message)
    setCategorias((cat.data ?? []) as Categoria[])
    setLancamentos((lan.data ?? []).map(num) as Lancamento[])
    setContas((con.data ?? []).map(num) as ContaPlanejada[])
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

  return {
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
