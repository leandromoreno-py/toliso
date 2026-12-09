import { useState, type FormEvent } from 'react'
import { brl, diaMes, hojeIso, lerValor } from '../lib/format'
import { somarMeses } from '../lib/extrato'
import { RECORRENCIAS, type Categoria, type ContaPlanejada, type Lancamento, type Recorrencia, type SituacaoConta, type Tipo } from '../lib/types'
import type { CriarCategoria, NovaConta } from '../hooks/useFinancas'
import { IconeLixo } from './Icones'
import { SeletorCategoria } from './Categorias'
import type { ReactNode } from 'react'

export function situacao(c: ContaPlanejada, hoje = hojeIso()): SituacaoConta {
  if (c.pago_em) return 'pago'
  return c.vencimento < hoje ? 'atrasado' : 'pendente'
}
const ROTULO: Record<SituacaoConta, string> = { pago: 'Pago', pendente: 'Pendente', atrasado: 'Atrasado' }
const rotulo = (c: ContaPlanejada, s: SituacaoConta) => (c.tipo === 'receita' && s === 'pago' ? 'Recebido' : ROTULO[s])

const recorrenciaTexto = (c: ContaPlanejada) =>
  c.recorrencia === 'parcelada' ? `Parcela ${c.parcela_atual}/${c.parcelas_total}` : RECORRENCIAS.find((r) => r.valor === c.recorrencia)?.nome

interface Props {
  contas: ContaPlanejada[]
  categorias: Categoria[]
  compacto: boolean
  pagar: (id: string) => void
  desfazer: (id: string) => void
  excluir: (id: string) => void
  adicionar: (n: NovaConta) => Promise<boolean>
  criarCategoria: CriarCategoria
  /** lançamentos com data futura (parcelas do cartão, compras programadas) */
  programados: Lancamento[]
  excluirLancamento: (id: string) => void
  /** botão "programar parcelas restantes" */
  extra?: ReactNode
}

export function Planejamento({ contas, categorias, compacto, pagar, desfazer, excluir, adicionar, criarCategoria, programados, excluirLancamento, extra }: Props) {
  const [verProgramados, setVerProgramados] = useState(true)
  const totalProg = programados.reduce((a, l) => a + (l.tipo === 'receita' ? l.valor : -l.valor), 0)
  const nomeCat = (id: string | null) => categorias.find((c) => c.id === id)
  const [abrirForm, setAbrirForm] = useState(false)

  const Acao = ({ c }: { c: ContaPlanejada }) => c.pago_em
    ? <button className="botao botao-secundario" onClick={() => desfazer(c.id)}>Desfazer</button>
    : <button className="botao botao-secundario" onClick={() => pagar(c.id)}>{c.tipo === 'receita' ? 'Marcar recebido' : 'Marcar pago'}</button>

  const Excluir = ({ c }: { c: ContaPlanejada }) => (
    <button className="icone-botao pequeno discreto" aria-label={`Excluir ${c.nome}`}
      onClick={() => { if (confirm(`Excluir a conta “${c.nome}”?`)) excluir(c.id) }}><IconeLixo /></button>
  )

  return (
    <section id="planejamento" className="cartao planejamento">
      <div className="cartao-topo">
        <h2 className="subtitulo">Planejamento: a pagar e a receber</h2>
        <button className="botao botao-primario pequeno" onClick={() => setAbrirForm(!abrirForm)} aria-expanded={abrirForm}>
          {abrirForm ? 'Fechar' : '+ Nova conta'}
        </button>
      </div>
      <p className="nota">“Marcar pago/recebido” vira lançamento. Contas mensais e parceladas já agendam a próxima. Tudo aqui entra na previsão de saldo.</p>

      {extra}

      {abrirForm && <FormConta categorias={categorias} criarCategoria={criarCategoria} adicionar={async (n) => { const ok = await adicionar(n); if (ok) setAbrirForm(false); return ok }} />}

      {contas.length === 0 && programados.length === 0 && <p className="vazio">Nenhuma conta planejada para este mês.</p>}

      {contas.length > 0 && !compacto && (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr><th>Conta</th><th>Vencimento</th><th>Recorrência</th><th className="dir">Valor</th><th>Situação</th><th className="dir">Ação</th></tr>
            </thead>
            <tbody>
              {contas.map((c) => {
                const s = situacao(c)
                return (
                  <tr key={c.id}>
                    <td className="forte">{c.tipo === 'receita' && <span className="etiqueta etiqueta-pago mini">a receber</span>} {c.nome}</td>
                    <td>{diaMes(c.vencimento)}</td>
                    <td className="suave">{recorrenciaTexto(c)}</td>
                    <td className={c.tipo === 'receita' ? 'dir forte cor-receita' : 'dir forte'}>{c.tipo === 'receita' ? '+ ' : ''}{brl(c.valor)}</td>
                    <td><span className={`etiqueta etiqueta-${s}`}>{rotulo(c, s)}</span></td>
                    <td className="dir"><div className="acoes"><Acao c={c} /><Excluir c={c} /></div></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {contas.length > 0 && compacto && (
        <div className="cartoes-conta">
          {contas.map((c) => {
            const s = situacao(c)
            return (
              <div key={c.id} className="cartao-conta">
                <div className="linha-entre"><span className="forte">{c.nome}{c.tipo === 'receita' && <span className="etiqueta etiqueta-pago mini">a receber</span>}</span><span className={c.tipo === 'receita' ? 'forte cor-receita' : 'forte'}>{c.tipo === 'receita' ? '+ ' : ''}{brl(c.valor)}</span></div>
                <div className="linha-entre">
                  <span className="nota">Vence {diaMes(c.vencimento)} · {recorrenciaTexto(c)}</span>
                  <span className={`etiqueta etiqueta-${s}`}>{rotulo(c, s)}</span>
                </div>
                <div className="acoes"><Acao c={c} /><Excluir c={c} /></div>
              </div>
            )
          })}
        </div>
      )}
      {programados.length > 0 && (
        <div className="programados">
          <button type="button" className="programados-topo" aria-expanded={verProgramados} onClick={() => setVerProgramados(!verProgramados)}>
            <span className="forte">Parcelas do mês e lançamentos programados ({programados.length})</span>
            <span className={totalProg >= 0 ? 'forte cor-receita' : 'forte'}>{totalProg >= 0 ? '+ ' : '− '}{brl(Math.abs(totalProg))}</span>
          </button>
          <p className="nota">Parcelas de compras e lançamentos com data futura. Entram na previsão de saldo e viram “atuais” sozinhos quando a data chega — não precisa marcar como pago.</p>
          {verProgramados && (
            <ul className="itens">
              {programados.map((l) => {
                const r = l.tipo === 'receita'
                const c = nomeCat(l.categoria_id)
                return (
                  <li key={l.id} className="item">
                    <div className="item-texto">
                      <span className="item-nome">{l.descricao}</span>
                      <span className="nota com-bolinha">
                        <span className="bolinha" aria-hidden="true" style={{ background: c?.cor ?? 'var(--suave)' }} />
                        {c?.nome ?? 'Sem categoria'} · {diaMes(l.data)}
                        {l.forma_pagamento === 'credito' && ' · cartão'}
                        {l.data <= hojeIso() ? <span className="etiqueta etiqueta-pago mini">lançado</span> : <span className="etiqueta etiqueta-pendente mini">programado</span>}
                      </span>
                    </div>
                    <span className={r ? 'item-valor cor-receita' : 'item-valor'}>{r ? '+ ' : '− '}{brl(l.valor)}</span>
                    <button className="icone-botao pequeno discreto" aria-label={`Excluir ${l.descricao}`}
                      onClick={() => { if (confirm(`Excluir “${l.descricao}”?`)) excluirLancamento(l.id) }}><IconeLixo /></button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

function FormConta({ categorias, adicionar, criarCategoria }: { categorias: Categoria[]; adicionar: (n: NovaConta) => Promise<boolean>; criarCategoria: Props['criarCategoria'] }) {
  const [tipo, setTipo] = useState<Tipo>('despesa')
  const desp = categorias.filter((c) => c.tipo === 'despesa')
  const [nome, setNome] = useState('')
  const [valor, setValor] = useState('')
  const [vencimento, setVencimento] = useState(hojeIso)
  const [recorrencia, setRecorrencia] = useState<Recorrencia>('mensal')
  const [parcelas, setParcelas] = useState('2')
  const [inicial, setInicial] = useState('1')
  const [modoParcela, setModoParcela] = useState<'contas' | 'cartao'>('cartao')
  const [valorEh, setValorEh] = useState<'parcela' | 'total'>('parcela')
  const [categoria, setCategoria] = useState(desp.find((c) => c.nome === 'Contas')?.id ?? desp[0]?.id ?? '')
  const [erro, setErro] = useState<string | null>(null)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const v = lerValor(valor)
    const p = Number(parcelas)
    const k = Number(inicial)
    if (!nome.trim()) return setErro('Informe o nome da conta.')
    if (!(v > 0)) return setErro('Informe um valor válido.')
    if (recorrencia === 'parcelada' && !(p >= 2)) return setErro('Parcelas: mínimo 2.')
    if (recorrencia === 'parcelada' && !(k >= 1 && k <= p)) return setErro(`A parcela atual deve estar entre 1 e ${p || '…'}.`)
    setErro(null)
    const valorParcela = recorrencia === 'parcelada' && valorEh === 'total' ? Math.round((v / p) * 100) / 100 : v
    await adicionar({
      tipo, nome: nome.trim(), valor: valorParcela, vencimento, recorrencia, parcelas_total: recorrencia === 'parcelada' ? p : null,
      categoria_id: categoria || null, parcela_inicial: k, modo_parcela: modoParcela,
    })
  }

  return (
    <form className="form-conta" onSubmit={enviar}>
      <div role="group" aria-label="Tipo" className="alternador">
        <button type="button" aria-pressed={tipo === 'despesa'} onClick={() => { setTipo('despesa'); setCategoria(desp.find((c) => c.nome === 'Contas')?.id ?? desp[0]?.id ?? '') }}>A pagar</button>
        <button type="button" aria-pressed={tipo === 'receita'} onClick={() => { setTipo('receita'); setCategoria(categorias.find((c) => c.tipo === 'receita')?.id ?? '') }}>A receber</button>
      </div>
      <div className="linha-campos">
        <label className="campo">Conta<input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={tipo === 'receita' ? 'Ex.: Salário' : 'Ex.: Aluguel'} maxLength={80} /></label>
        <label className="campo">Valor (R$)<input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" /></label>
        <label className="campo">Vencimento<input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} required /></label>
      </div>
      <div className="linha-campos">
        <label className="campo">Recorrência
          <select value={recorrencia} onChange={(e) => setRecorrencia(e.target.value as Recorrencia)}>
            {RECORRENCIAS.map((r) => <option key={r.valor} value={r.valor}>{r.nome}</option>)}
          </select>
        </label>
        {recorrencia === 'parcelada' && (
          <>
            <label className="campo">Nº de parcelas<input type="number" min={2} max={120} value={parcelas} onChange={(e) => setParcelas(e.target.value)} /></label>
            <label className="campo">Parcela deste mês<input type="number" min={1} max={Number(parcelas) || 120} value={inicial} onChange={(e) => setInicial(e.target.value)} /></label>
          </>
        )}
      </div>
      {recorrencia === 'parcelada' && (
        <div className="opcoes-importar">
          <fieldset className="grupo-opcao">
            <legend>O valor informado é</legend>
            <label className="caixa"><input type="radio" name="valorEh" checked={valorEh === 'parcela'} onChange={() => setValorEh('parcela')} /> o valor de cada parcela</label>
            <label className="caixa"><input type="radio" name="valorEh" checked={valorEh === 'total'} onChange={() => setValorEh('total')} /> o valor total da compra (divide pelas parcelas)</label>
          </fieldset>
          <fieldset className="grupo-opcao">
            <legend>Como é cobrado?</legend>
            <label className="caixa"><input type="radio" name="modoParcela" checked={modoParcela === 'cartao'} onChange={() => setModoParcela('cartao')} /> No cartão de crédito — entra sozinho todo mês (lançamento programado)</label>
            <label className="caixa"><input type="radio" name="modoParcela" checked={modoParcela === 'contas'} onChange={() => setModoParcela('contas')} /> Boleto/carnê — uma conta por mês para “Marcar pago”</label>
          </fieldset>
          <ResumoParcelas valor={lerValor(valor)} total={Number(parcelas)} inicial={Number(inicial)} valorEh={valorEh} vencimento={vencimento} />
        </div>
      )}
      <SeletorCategoria tipo={tipo} categorias={categorias} valor={categoria} onChange={setCategoria} criar={criarCategoria} />
      {erro && <p className="aviso aviso-erro" role="alert">{erro}</p>}
      <button className="botao botao-primario">{recorrencia === 'parcelada' ? 'Salvar parcelas' : 'Salvar conta'}</button>
    </form>
  )
}

function ResumoParcelas({ valor, total, inicial, valorEh, vencimento }: { valor: number; total: number; inicial: number; valorEh: 'parcela' | 'total'; vencimento: string }) {
  if (!(valor > 0) || !(total >= 2) || !(inicial >= 1 && inicial <= total)) return null
  const vp = valorEh === 'total' ? valor / total : valor
  const restantes = total - inicial + 1
  const ultima = somarMeses(vencimento, restantes - 1)
  return (
    <p className="nota">
      Serão criadas <b>{restantes} parcelas</b> de <b>{brl(vp)}</b> (parcela {inicial} a {total}), de {diaMes(vencimento)} até {diaMes(ultima)}/{ultima.slice(2, 4)} — total {brl(vp * restantes)}.
    </p>
  )
}
