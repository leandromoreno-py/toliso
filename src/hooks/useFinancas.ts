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
    if (error) { setErro(error.message); return false }
    await carregar()
    return true
  }

  return {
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
