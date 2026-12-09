export type Tipo = 'despesa' | 'receita'
export type Recorrencia = 'unica' | 'mensal' | 'parcelada'
export type FormaPagamento = 'pix' | 'credito' | 'debito' | 'dinheiro' | 'boleto' | 'transferencia' | 'outro'

export interface Categoria {
  id: string
  nome: string
  tipo: Tipo
  cor: string
}

export interface Lancamento {
  id: string
  tipo: Tipo
  descricao: string
  valor: number
  data: string // AAAA-MM-DD
  categoria_id: string | null
  forma_pagamento: FormaPagamento | null
  conta_id: string | null
  importado_id?: string | null
  grupo_parcela?: string | null
  parcela_num?: number | null
  parcela_total?: number | null
}

export interface ContaPlanejada {
  id: string
  tipo: Tipo
  nome: string
  valor: number
  vencimento: string
  recorrencia: Recorrencia
  parcela_atual: number | null
  parcelas_total: number | null
  categoria_id: string | null
  pago_em: string | null
  lancamento_id: string | null
  grupo_parcela?: string | null
}

export type SituacaoConta = 'pago' | 'pendente' | 'atrasado'

export const FORMAS: { valor: FormaPagamento; nome: string }[] = [
  { valor: 'pix', nome: 'Pix' },
  { valor: 'credito', nome: 'Cartão de crédito' },
  { valor: 'debito', nome: 'Débito' },
  { valor: 'dinheiro', nome: 'Dinheiro' },
  { valor: 'boleto', nome: 'Boleto' },
  { valor: 'transferencia', nome: 'Transferência' },
  { valor: 'outro', nome: 'Outro' },
]

export const RECORRENCIAS: { valor: Recorrencia; nome: string }[] = [
  { valor: 'unica', nome: 'Única' },
  { valor: 'mensal', nome: 'Mensal' },
  { valor: 'parcelada', nome: 'Parcelada' },
]
