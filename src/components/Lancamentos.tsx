import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { brl, diaMes, hojeIso, lerValor } from '../lib/format'
import { FORMAS, type Categoria, type FormaPagamento, type Lancamento, type Tipo } from '../lib/types'
import type { CriarCategoria, NovoLancamento as Novo } from '../hooks/useFinancas'
import { IconeLixo } from './Icones'
import { SeletorCategoria } from './Categorias'

interface NovoProps {
  categorias: Categoria[]
  adicionar: (n: Novo) => Promise<boolean>
  criarCategoria: CriarCategoria
}

export function NovoLancamento({ categorias, adicionar, criarCategoria }: NovoProps) {
  const [tipo, setTipo] = useState<Tipo>('despesa')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [data, setData] = useState(hojeIso)
  const [categoria, setCategoria] = useState('')
  const [forma, setForma] = useState<FormaPagamento>('pix')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const opcoes = useMemo(() => categorias.filter((c) => c.tipo === tipo), [categorias, tipo])
  // ao trocar o tipo (ou se a categoria escolhida sumir), seleciona a primeira da lista
  useEffect(() => { if (!opcoes.some((c) => c.id === categoria)) setCategoria(opcoes[0]?.id ?? '') }, [opcoes, categoria])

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
      {data > hojeIso() && <p className="nota">Data no futuro: fica como <b>programado</b> e já entra na previsão de saldo.</p>}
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
      <SeletorCategoria tipo={tipo} categorias={categorias} valor={categoria} onChange={setCategoria} criar={criarCategoria} />
      <label className="campo">{tipo === 'despesa' ? 'Pagamento' : 'Recebido via'}
        <select value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
          {FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.nome}</option>)}
        </select>
      </label>
      {erro && <p className="aviso aviso-erro" role="alert">{erro}</p>}
      <button className="botao botao-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Adicionar lançamento'}</button>
    </form>
  )
}

export function ListaLancamentos({ itens, categorias, excluir, importar }: { itens: Lancamento[]; categorias: Categoria[]; excluir: (id: string) => void; importar: () => void }) {
  const hoje = hojeIso()
  const [todos, setTodos] = useState(false)
  const cat = (id: string | null) => categorias.find((c) => c.id === id)
  const visiveis = todos ? itens : itens.slice(0, 6)

  return (
    <div className="cartao lista">
      <div className="cartao-topo">
        <h2 className="subtitulo">{todos ? 'Lançamentos do mês' : 'Últimos lançamentos'}</h2>
        <div className="acoes">
          {itens.length > 6 && <button className="botao-link" onClick={() => setTodos(!todos)}>{todos ? 'Ver menos' : `Ver todos (${itens.length})`}</button>}
          <button className="botao botao-secundario" onClick={importar}>Importar extrato</button>
        </div>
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
                <span className="nota com-bolinha"><span className="bolinha" aria-hidden="true" style={{ background: cat(l.categoria_id)?.cor ?? 'var(--suave)' }} />{cat(l.categoria_id)?.nome ?? 'Sem categoria'} · {diaMes(l.data)}{l.data > hoje && <span className="etiqueta etiqueta-pendente mini">programado</span>}</span>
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
