import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { brl, diaMes, hojeIso, lerValor } from '../lib/format'
import { FORMAS, type Categoria, type FormaPagamento, type Lancamento, type Tipo } from '../lib/types'
import type { NovoLancamento as Novo } from '../hooks/useFinancas'
import { IconeLixo } from './Icones'

export function NovoLancamento({ categorias, adicionar }: { categorias: Categoria[]; adicionar: (n: Novo) => Promise<boolean> }) {
  const [tipo, setTipo] = useState<Tipo>('despesa')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [data, setData] = useState(hojeIso)
  const [categoria, setCategoria] = useState('')
  const [forma, setForma] = useState<FormaPagamento>('pix')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const opcoes = useMemo(() => categorias.filter((c) => c.tipo === tipo), [categorias, tipo])
  useEffect(() => { setCategoria(opcoes[0]?.id ?? '') }, [opcoes])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const v = lerValor(valor)
    if (!descricao.trim()) return setErro('Informe a descrição.')
    if (!(v > 0)) return setErro('Informe um valor válido, ex.: 45,90')
    setErro(null)
    setSalvando(true)
    const ok = await adicionar({ tipo, descricao: descricao.trim(), valor: v, data, categoria_id: categoria || null, forma_pagamento: forma })
    setSalvando(false)
    if (ok) { setDescricao(''); setValor('') }
  }

  return (
    <form className="cartao formulario" onSubmit={enviar}>
      <h2 className="subtitulo">Novo lançamento</h2>
      <div role="group" aria-label="Tipo" className="alternador">
        <button type="button" aria-pressed={tipo === 'despesa'} onClick={() => setTipo('despesa')}>Compra</button>
        <button type="button" aria-pressed={tipo === 'receita'} onClick={() => setTipo('receita')}>Recebimento</button>
      </div>
      <label className="campo">Descrição
        <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder={tipo === 'despesa' ? 'Ex.: Supermercado' : 'Ex.: Salário'} maxLength={120} />
      </label>
      <div className="linha-campos">
        <label className="campo">Valor (R$)
          <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" />
        </label>
        <label className="campo">Data
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} required />
        </label>
      </div>
      <div className="linha-campos">
        <label className="campo">Categoria
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {opcoes.length === 0 && <option value="">Sem categoria</option>}
            {opcoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label className="campo">{tipo === 'despesa' ? 'Pagamento' : 'Recebido via'}
          <select value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
            {FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.nome}</option>)}
          </select>
        </label>
      </div>
      {erro && <p className="aviso aviso-erro" role="alert">{erro}</p>}
      <button className="botao botao-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Adicionar lançamento'}</button>
    </form>
  )
}

export function ListaLancamentos({ itens, categorias, excluir }: { itens: Lancamento[]; categorias: Categoria[]; excluir: (id: string) => void }) {
  const [todos, setTodos] = useState(false)
  const nomeCat = (id: string | null) => categorias.find((c) => c.id === id)?.nome ?? 'Sem categoria'
  const visiveis = todos ? itens : itens.slice(0, 6)

  return (
    <div className="cartao lista">
      <div className="cartao-topo">
        <h2 className="subtitulo">{todos ? 'Lançamentos do mês' : 'Últimos lançamentos'}</h2>
        {itens.length > 6 && <button className="botao-link" onClick={() => setTodos(!todos)}>{todos ? 'Ver menos' : `Ver todos (${itens.length})`}</button>}
      </div>
      {itens.length === 0 && <p className="vazio">Nenhum lançamento neste mês ainda.</p>}
      <ul className="itens">
        {visiveis.map((l) => {
          const r = l.tipo === 'receita'
          return (
            <li key={l.id} className="item">
              <span aria-hidden="true" className={r ? 'chip chip-receita' : 'chip chip-despesa'}>{r ? '+' : '−'}</span>
              <div className="item-texto">
                <span className="item-nome">{l.descricao}</span>
                <span className="nota">{nomeCat(l.categoria_id)} · {diaMes(l.data)}</span>
              </div>
              <span className={r ? 'item-valor cor-receita' : 'item-valor'}>{r ? '+ ' : '− '}{brl(l.valor)}</span>
              <button className="icone-botao pequeno discreto" aria-label={`Excluir ${l.descricao}`}
                onClick={() => { if (confirm(`Excluir “${l.descricao}”?`)) excluir(l.id) }}>
                <IconeLixo />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
