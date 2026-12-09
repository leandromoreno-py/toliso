import { useState, type FormEvent } from 'react'
import { brl, diaMes, hojeIso, lerValor, nomeMes } from '../lib/format'
import { lerParcela } from '../lib/extrato'
import type { Categoria, Lancamento } from '../lib/types'
import type { Financas } from '../hooks/useFinancas'
import { IconeLixo } from './Icones'
import { Confirmar } from './Confirmar'

const IconeLapis = () => (
  <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
  </svg>
)

interface Props {
  itens: Lancamento[]
  categorias: Categoria[]
  mes: Date
  f: Pick<Financas, 'excluirLancamento' | 'excluirLancamentos' | 'atualizarLancamento' | 'categorizarLancamentos' | 'atualizarParcelas'>
  importar: () => void
}

type Pedido = { tipo: 'selecionados' } | { tipo: 'todos' } | { tipo: 'um'; l: Lancamento }

export function ListaLancamentos({ itens, categorias, mes, f, importar }: Props) {
  const hoje = hojeIso()
  const [todos, setTodos] = useState(false)
  const [selecionando, setSelecionando] = useState(false)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [editando, setEditando] = useState<string | null>(null)
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const cat = (id: string | null) => categorias.find((c) => c.id === id)
  const visiveis = todos || selecionando ? itens : itens.slice(0, 6)

  const alternar = (id: string) => setMarcados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const todosMarcados = itens.length > 0 && itens.every((l) => marcados.has(l.id))
  const sair = () => { setSelecionando(false); setMarcados(new Set()) }
  const selecionados = itens.filter((l) => marcados.has(l.id))
  const soma = (ls: Lancamento[]) => ls.reduce((a, l) => a + (l.tipo === 'receita' ? l.valor : -l.valor), 0)

  // categoria em lote: só oferece categorias do mesmo tipo dos selecionados
  const tiposSel = new Set(selecionados.map((l) => l.tipo))
  const catsLote = tiposSel.size === 1 ? categorias.filter((c) => tiposSel.has(c.tipo)) : []

  async function executarPedido() {
    if (!pedido) return
    setOcupado(true)
    if (pedido.tipo === 'um') await f.excluirLancamento(pedido.l.id)
    else if (pedido.tipo === 'selecionados') { await f.excluirLancamentos([...marcados]); sair() }
    else { await f.excluirLancamentos(itens.map((l) => l.id)); sair() }
    setOcupado(false)
    setPedido(null)
  }

  const alvo = pedido?.tipo === 'um' ? [pedido.l] : pedido?.tipo === 'selecionados' ? selecionados : pedido?.tipo === 'todos' ? itens : []

  return (
    <div className="cartao lista">
      <div className="cartao-topo">
        <h2 className="subtitulo">{todos || selecionando ? 'Lançamentos do mês' : 'Últimos lançamentos'}</h2>
        <div className="acoes">
          {!selecionando && itens.length > 6 && <button className="botao-link" onClick={() => setTodos(!todos)}>{todos ? 'Ver menos' : `Ver todos (${itens.length})`}</button>}
          {itens.length > 0 && (
            <button className="botao botao-secundario" aria-pressed={selecionando} onClick={() => (selecionando ? sair() : setSelecionando(true))}>
              {selecionando ? 'Concluir' : 'Selecionar'}
            </button>
          )}
          {!selecionando && <button className="botao botao-secundario" onClick={importar}>Importar extrato</button>}
        </div>
      </div>

      {selecionando && (
        <div className="barra-selecao" role="toolbar" aria-label="Ações para os selecionados">
          <label className="caixa">
            <input type="checkbox" checked={todosMarcados}
              onChange={(e) => setMarcados(e.target.checked ? new Set(itens.map((l) => l.id)) : new Set())} />
            {marcados.size ? `${marcados.size} selecionados` : 'Selecionar todos'}
          </label>
          <div className="acoes">
            <select className="le-categoria" aria-label="Mudar categoria dos selecionados" value="" disabled={!catsLote.length}
              title={tiposSel.size > 1 ? 'Selecione só despesas ou só receitas para trocar a categoria' : undefined}
              onChange={async (e) => { if (e.target.value) { await f.categorizarLancamentos([...marcados], e.target.value === '-' ? null : e.target.value) } }}>
              <option value="">Mudar categoria…</option>
              <option value="-">Sem categoria</option>
              {catsLote.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <button className="botao botao-perigo-leve" disabled={!marcados.size} onClick={() => setPedido({ tipo: 'selecionados' })}>
              Excluir selecionados
            </button>
            <button className="botao-link perigo" onClick={() => setPedido({ tipo: 'todos' })}>Excluir todos do mês</button>
          </div>
        </div>
      )}

      {itens.length === 0 && <p className="vazio">Nenhum lançamento neste mês ainda.</p>}
      <ul className="itens">
        {visiveis.map((l) => {
          const r = l.tipo === 'receita'
          if (editando === l.id) {
            return (
              <li key={l.id}>
                <Edicao l={l} categorias={categorias} cancelar={() => setEditando(null)}
                  salvar={async (m, todas) => {
                    let ok = await f.atualizarLancamento(l.id, m)
                    if (ok && todas && l.grupo_parcela) ok = await f.atualizarParcelas(l.grupo_parcela, lerParcela(m.descricao)?.base ?? m.descricao, m.categoria_id)
                    if (ok) setEditando(null)
                  }} />
              </li>
            )
          }
          return (
            <li key={l.id} className={selecionando && marcados.has(l.id) ? 'item marcado' : 'item'}>
              {selecionando
                ? <input type="checkbox" className="caixa-item" checked={marcados.has(l.id)} onChange={() => alternar(l.id)} aria-label={`Selecionar ${l.descricao}`} />
                : <span aria-hidden="true" className={r ? 'chip chip-receita' : 'chip chip-despesa'}>{r ? '+' : '−'}</span>}
              <div className="item-texto">
                <span className="item-nome">{l.descricao}</span>
                <span className="nota com-bolinha">
                  <span className="bolinha" aria-hidden="true" style={{ background: cat(l.categoria_id)?.cor ?? 'var(--suave)' }} />
                  {cat(l.categoria_id)?.nome ?? 'Sem categoria'} · {diaMes(l.data)}
                  {l.data > hoje && <span className="etiqueta etiqueta-pendente mini">programado</span>}
                </span>
              </div>
              <span className={r ? 'item-valor cor-receita' : 'item-valor'}>{r ? '+ ' : '− '}{brl(l.valor)}</span>
              {!selecionando && (
                <>
                  <button className="icone-botao pequeno discreto neutro" aria-label={`Editar ${l.descricao}`} onClick={() => setEditando(l.id)}><IconeLapis /></button>
                  <button className="icone-botao pequeno discreto" aria-label={`Excluir ${l.descricao}`} onClick={() => setPedido({ tipo: 'um', l })}><IconeLixo /></button>
                </>
              )}
            </li>
          )
        })}
      </ul>

      {pedido && (
        <Confirmar
          titulo={pedido.tipo === 'todos' ? `Excluir todos os lançamentos de ${nomeMes(mes)}?` : pedido.tipo === 'um' ? 'Excluir lançamento?' : `Excluir ${alvo.length} lançamentos?`}
          rotuloConfirmar={pedido.tipo === 'todos' ? `Excluir os ${alvo.length}` : 'Excluir'}
          perigo ocupado={ocupado} confirmar={executarPedido} cancelar={() => setPedido(null)}>
          {pedido.tipo === 'um'
            ? <p>“{pedido.l.descricao}” ({brl(pedido.l.valor)}) será excluído.</p>
            : <p><b>{alvo.length} lançamentos</b> (saldo de {brl(soma(alvo))}) serão excluídos{pedido.tipo === 'todos' ? ' — inclusive os programados deste mês' : ''}.</p>}
          <p className="nota">Não dá para desfazer. Lançamentos de outros meses não são afetados. Se forem de um extrato, você pode importá-lo de novo depois.</p>
        </Confirmar>
      )}
    </div>
  )
}

function Edicao({ l, categorias, salvar, cancelar }: {
  l: Lancamento; categorias: Categoria[]
  salvar: (m: { descricao: string; categoria_id: string | null; valor: number; data: string }, todasParcelas: boolean) => Promise<void>; cancelar: () => void
}) {
  const ehParcela = !!(l.grupo_parcela && l.parcela_total)
  const [todas, setTodas] = useState(true)
  const [descricao, setDescricao] = useState(l.descricao)
  const [categoria, setCategoria] = useState(l.categoria_id ?? '')
  const [valor, setValor] = useState(l.valor.toFixed(2).replace('.', ','))
  const [data, setData] = useState(l.data)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const v = lerValor(valor)
    if (!descricao.trim()) return setErro('Informe o nome.')
    if (!(v > 0)) return setErro('Valor inválido.')
    setSalvando(true)
    await salvar({ descricao: descricao.trim(), categoria_id: categoria || null, valor: v, data }, ehParcela && todas)
    setSalvando(false)
  }

  return (
    <form className="edicao" onSubmit={enviar} onKeyDown={(e) => { if (e.key === 'Escape') cancelar() }}>
      <div className="linha-campos">
        <label className="campo campo-largo">Nome<input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={120} autoFocus /></label>
        <label className="campo">Categoria
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Sem categoria</option>
            {categorias.filter((c) => c.tipo === l.tipo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
      </div>
      <div className="linha-campos">
        <label className="campo">Valor (R$)<input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" /></label>
        <label className="campo">Data<input type="date" value={data} onChange={(e) => setData(e.target.value)} required /></label>
      </div>
      {ehParcela && (
        <label className="caixa">
          <input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} />
          Aplicar nome e categoria a todas as {l.parcela_total} parcelas desta compra
        </label>
      )}
      {erro && <p className="aviso aviso-erro" role="alert">{erro}</p>}
      <div className="acoes">
        <button type="button" className="botao botao-secundario" onClick={cancelar}>Cancelar</button>
        <button className="botao botao-primario pequeno" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </form>
  )
}
