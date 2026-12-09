import { useEffect, useMemo, useRef, useState } from 'react'
import { brl, diaMes } from '../lib/format'
import {
  acharParcela, chaveParcela, decodificar, grupoParcela, diasEntre, lerExtrato, lerParcela, normalizarDescricao, provavelmenteIgnorar,
  somarMeses, sugerirCategoria, type InfoParcela, type MapaCsv, type ResultadoLeitura,
} from '../lib/extrato'
import { FORMAS, type Categoria, type ContaPlanejada, type FormaPagamento, type Tipo } from '../lib/types'
import type { Financas } from '../hooks/useFinancas'

type Situacao = 'novo' | 'importado' | 'parcela' | 'parecido'

interface Linha {
  chaveArquivo: string
  chave: string // a que será gravada (parcelas usam chave própria, igual em todas as faturas)
  data: string // data que veio no arquivo
  descricao: string
  valor: number // sempre positivo
  tipo: Tipo
  categoria_id: string
  marcada: boolean
  situacao: Situacao
  detalhe?: string
  parcela: InfoParcela | null
}

interface Props {
  categorias: Categoria[]
  contas: ContaPlanejada[]
  f: Pick<Financas, 'importarLancamentos' | 'chavesJaImportadas' | 'historicoCategorias' | 'dadosConferencia'>
  fechar: () => void
}

const lerLocal = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const gravarLocal = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } }

/** Próxima data com o dia de vencimento, a partir da compra mais recente. */
function vencimentoPadrao(maisRecente: string): string {
  const dia = Math.min(28, Math.max(1, Number(lerLocal('toliso.diaVencimento')) || 10))
  const [a, m, d] = maisRecente.split('-').map(Number)
  const alvo = d <= dia ? new Date(a, m - 1, dia) : new Date(a, m, dia)
  return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(alvo.getDate()).padStart(2, '0')}`
}

const ROTULO_SITUACAO: Record<Exclude<Situacao, 'novo'>, string> = {
  importado: 'já importado',
  parcela: 'parcela já cadastrada',
  parecido: 'parece já cadastrado',
}

export function ImportarExtrato({ categorias, contas, f, fechar }: Props) {
  const [texto, setTexto] = useState<string | null>(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [leitura, setLeitura] = useState<ResultadoLeitura | null>(null)
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [chavesParcelas, setChavesParcelas] = useState<Set<string>>(new Set())
  const [forma, setForma] = useState<FormaPagamento>('debito')
  const [modoData, setModoData] = useState<'mes' | 'arquivo' | 'vencimento'>('mes')
  const [mesFatura, setMesFatura] = useState('') // AAAA-MM
  const [vencimento, setVencimento] = useState('')
  const [programar, setProgramar] = useState(true)
  const [lendo, setLendo] = useState(false)
  const [gravando, setGravando] = useState(false)
  const [resultado, setResultado] = useState<{ gravadas: number; erro?: string } | null>(null)
  const dialogo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogo.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !gravando) fechar() }
    window.addEventListener('keydown', tecla)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', tecla); document.body.style.overflow = '' }
  }, [fechar, gravando])

  const cartao = forma === 'credito'
  const usarVencimento = cartao && modoData === 'vencimento' && !!vencimento
  const usarMes = cartao && modoData === 'mes' && !!mesFatura
  /** Data em que o item será lançado. */
  const dataEfetiva = (l: Linha) => {
    if (usarVencimento) return vencimento
    // mês da fatura: compras do mês mantêm a data; as de meses anteriores (ex.: parcelas com data de abertura) vão para o dia 1
    if (usarMes && l.data.slice(0, 7) < mesFatura) return `${mesFatura}-01`
    return l.data
  }

  async function processar(t: string, mapa?: MapaCsv) {
    setLendo(true)
    try {
      const r = lerExtrato(t, mapa)
      setLeitura(r)
      if (!r.linhas.length) { setLinhas([]); return }
      const ehCartao = !!r.csv?.mapa.positivoEhGasto
      if (!mapa) setForma(ehCartao ? 'credito' : 'debito')
      const datas = r.linhas.map((l) => l.data).sort()
      if (!mapa) { setVencimento(vencimentoPadrao(datas[datas.length - 1])); setMesFatura(datas[datas.length - 1].slice(0, 7)) }

      const itens = r.linhas.map((l) => {
        const parcela = lerParcela(l.descricao)
        const valor = Math.abs(l.valor)
        return { l, parcela, valor, chave: parcela ? chaveParcela(parcela, parcela.atual, valor) : l.chave }
      })
      const [ja, hist, conf] = await Promise.all([
        f.chavesJaImportadas([...new Set(itens.flatMap((i) => [i.l.chave, i.chave]))]),
        f.historicoCategorias(),
        f.dadosConferencia(somarMeses(datas[0], -2), somarMeses(datas[datas.length - 1], 2)),
      ])
      setChavesParcelas(conf.chavesParcelas)
      const chavesDoArquivo = new Set(itens.flatMap((i) => [i.l.chave, i.chave]))
      const outros = conf.existentes.filter((e) => !e.importado_id || !chavesDoArquivo.has(e.importado_id))

      setLinhas(itens.map(({ l, parcela, valor, chave }) => {
        const tipo: Tipo = l.valor > 0 ? 'receita' : 'despesa'
        let situacao: Situacao = 'novo'
        let detalhe: string | undefined
        if (ja.has(l.chave) || ja.has(chave)) situacao = 'importado'
        else if (parcela && acharParcela(conf.chavesParcelas, parcela, parcela.atual, valor)) {
          situacao = 'parcela'; detalhe = 'programada numa importação anterior'
        } else {
          // mesma parcela cadastrada de outro jeito (ex.: importada antes desta versão)
          const mesmaParcela = parcela && outros.find((e) => {
            const p = lerParcela(e.descricao)
            return e.tipo === tipo && p && p.atual === parcela.atual && p.total === parcela.total &&
              normalizarDescricao(p.base) === normalizarDescricao(parcela.base) && Math.abs(e.valor - valor) <= 1
          })
          if (mesmaParcela) { situacao = 'parcela'; detalhe = `“${mesmaParcela.descricao}” em ${diaMes(mesmaParcela.data)}` }
          else {
            // mesmo valor, perto da data (ou mesma descrição): provavelmente já lançado à mão ou na fatura anterior
            const parecido = outros.find((e) => e.tipo === tipo && Math.abs(e.valor - valor) < 0.005 &&
              (Math.abs(diasEntre(e.data, l.data)) <= 3 || normalizarDescricao(e.descricao) === normalizarDescricao(l.descricao)))
            if (parecido) { situacao = 'parecido'; detalhe = `“${parecido.descricao}” em ${diaMes(parecido.data)}` }
          }
        }
        return {
          chaveArquivo: l.chave, chave, data: l.data, descricao: l.descricao.slice(0, 120), valor, tipo, parcela,
          categoria_id: sugerirCategoria(parcela?.base ?? l.descricao, tipo, categorias, hist) ?? '',
          situacao, detalhe, marcada: situacao === 'novo' && !provavelmenteIgnorar(l.descricao, tipo),
        }
      }))
    } catch {
      setLeitura({ formato: 'csv', linhas: [], avisos: ['Não consegui ler este arquivo. Tente exportar o extrato em OFX ou CSV.'] })
      setLinhas([])
    } finally {
      setLendo(false)
    }
  }

  async function escolherArquivo(arq: File | undefined) {
    if (!arq) return
    setResultado(null)
    setNomeArquivo(arq.name)
    const t = decodificar(await arq.arrayBuffer())
    setTexto(t)
    await processar(t)
  }

  const mudar = (i: number, m: Partial<Linha>) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...m } : l)))
  const bloqueada = (l: Linha) => l.situacao === 'importado'
  const disponiveis = linhas.filter((l) => !bloqueada(l))
  const marcadas = linhas.filter((l) => l.marcada && !bloqueada(l))
  const todasMarcadas = disponiveis.length > 0 && marcadas.length === disponiveis.length

  /** Parcelas futuras que serão criadas como lançamentos programados. */
  const futuras = useMemo(() => {
    if (!programar) return []
    const out: { tipo: Tipo; descricao: string; valor: number; data: string; categoria_id: string | null; importado_id: string; grupo_parcela: string; parcela_num: number; parcela_total: number }[] = []
    for (const l of marcadas) {
      const p = l.parcela
      if (!p || p.atual >= p.total) continue
      for (let n = p.atual + 1; n <= p.total; n++) {
        if (acharParcela(chavesParcelas, p, n, l.valor)) continue
        out.push({
          tipo: l.tipo, descricao: `${p.base} - Parcela ${n}/${p.total}`.slice(0, 120), valor: l.valor,
          data: somarMeses(dataEfetiva(l), n - p.atual), categoria_id: l.categoria_id || null, importado_id: chaveParcela(p, n, l.valor),
          grupo_parcela: grupoParcela(p, l.valor), parcela_num: n, parcela_total: p.total,
        })
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcadas, programar, chavesParcelas, usarVencimento, vencimento, usarMes, mesFatura])

  const totais = useMemo(() => ({
    saidas: marcadas.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0),
    entradas: marcadas.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0),
    futuras: futuras.reduce((a, l) => a + l.valor, 0),
  }), [marcadas, futuras])

  const contaCartao = contas.find((c) => !c.pago_em && c.tipo === 'despesa' && /cart[aã]o|fatura|cr[eé]dito|nubank/i.test(c.nome))
  const qtdParcelas = linhas.filter((l) => l.parcela).length

  async function importar() {
    setGravando(true)
    let r: { gravadas: number; erro?: string }
    try {
      if (usarVencimento) gravarLocal('toliso.diaVencimento', String(Number(vencimento.slice(8, 10))))
      r = await f.importarLancamentos([
        ...marcadas.map((l) => ({
          tipo: l.tipo, descricao: l.descricao.trim() || 'Sem descrição', valor: Math.round(l.valor * 100) / 100,
          data: dataEfetiva(l), categoria_id: l.categoria_id || null, forma_pagamento: forma, importado_id: l.chave,
          ...(l.parcela ? { grupo_parcela: grupoParcela(l.parcela, l.valor), parcela_num: l.parcela.atual, parcela_total: l.parcela.total } : {}),
        })),
        ...futuras.map((x) => ({ ...x, valor: Math.round(x.valor * 100) / 100, forma_pagamento: forma })),
      ])
    } catch {
      r = { gravadas: 0, erro: 'Sem conexão com o servidor. Confira a internet e tente de novo — nada será duplicado.' }
    } finally {
      setGravando(false)
    }
    setResultado(r)
    if (!r.erro) {
      setChavesParcelas((s) => new Set([...s, ...futuras.map((x) => x.importado_id)]))
      setLinhas((ls) => ls.map((l) => (l.marcada && !bloqueada(l) ? { ...l, situacao: 'importado', marcada: false } : l)))
    }
  }

  const mapa = leitura?.csv?.mapa
  const cab = leitura?.csv?.cabecalho ?? []
  const SeletorColuna = ({ rotulo, campo }: { rotulo: string; campo: 'data' | 'descricao' | 'valor' }) => (
    <label className="campo">{rotulo}
      <select value={mapa?.[campo] ?? 0} onChange={(e) => texto && mapa && processar(texto, { ...mapa, [campo]: Number(e.target.value), credito: undefined, debito: undefined, ...(campo === 'descricao' ? { descricao2: undefined } : {}) })}>
        {cab.map((c, i) => <option key={i} value={i}>{c || `Coluna ${i + 1}`}</option>)}
      </select>
    </label>
  )

  return (
    <div className="sobreposicao" onMouseDown={(e) => { if (e.target === e.currentTarget && !gravando) fechar() }}>
      <div className="janela" role="dialog" aria-modal="true" aria-labelledby="titulo-importar" tabIndex={-1} ref={dialogo}>
        <div className="janela-topo">
          <h2 className="subtitulo" id="titulo-importar">Importar extrato</h2>
          <button className="botao-link" onClick={fechar} disabled={gravando}>Fechar</button>
        </div>

        <div className="janela-corpo">
          <label className="area-arquivo">
            <input type="file" accept=".ofx,.qfx,.csv,.txt,text/csv" onChange={(e) => escolherArquivo(e.target.files?.[0])} />
            <span className="forte">{nomeArquivo || 'Escolher arquivo do extrato'}</span>
            <span className="nota">Arquivos <b>OFX</b> (Itaú, Bradesco, BB, Caixa, Santander, Inter, Nubank…) ou <b>CSV</b> (Nubank, Inter, C6, planilhas). O arquivo é lido só no seu navegador.</span>
          </label>

          {!leitura && (
            <details className="ajuda">
              <summary>Como baixar o extrato do banco?</summary>
              <p className="nota">No app ou internet banking, abra <b>Extrato</b> e procure <b>Exportar</b> ou <b>Baixar</b>. Prefira o formato <b>OFX</b> (às vezes chamado “Money” ou “Quicken”). No Nubank: conta → Extrato → ícone de compartilhar → CSV/OFX; cartão → Fatura → Exportar CSV. Fatura de cartão em CSV é reconhecida automaticamente (valores positivos = gastos).</p>
            </details>
          )}

          {lendo && <p className="nota">Lendo o arquivo…</p>}
          {leitura?.avisos.map((a) => <p key={a} className="aviso aviso-alerta">{a}</p>)}

          {leitura?.formato === 'csv' && mapa && (
            <details className="ajuda" open={leitura.linhas.length === 0}>
              <summary>Colunas do arquivo (ajuste se algo veio trocado)</summary>
              <div className="linha-campos">
                <SeletorColuna rotulo="Data" campo="data" />
                <SeletorColuna rotulo="Descrição" campo="descricao" />
                <SeletorColuna rotulo="Valor" campo="valor" />
              </div>
              <label className="caixa">
                <input type="checkbox" checked={mapa.positivoEhGasto}
                  onChange={(e) => texto && processar(texto, { ...mapa, positivoEhGasto: e.target.checked })} />
                Valores positivos são gastos (fatura de cartão de crédito)
              </label>
            </details>
          )}

          {linhas.length > 0 && (
            <>
              <div className="opcoes-importar">
                <label className="campo campo-inline">Forma de pagamento
                  <select value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
                    {FORMAS.map((x) => <option key={x.valor} value={x.valor}>{x.nome}</option>)}
                  </select>
                </label>

                {cartao && (
                  <fieldset className="grupo-opcao">
                    <legend>Em que data lançar os itens da fatura?</legend>
                    <label className="caixa">
                      <input type="radio" name="modoData" checked={modoData === 'mes'} onChange={() => setModoData('mes')} />
                      No mês da fatura:
                      <input type="month" className="data-inline" value={mesFatura} aria-label="Mês da fatura"
                        onChange={(e) => { setMesFatura(e.target.value); setModoData('mes') }} />
                    </label>
                    <label className="caixa">
                      <input type="radio" name="modoData" checked={modoData === 'vencimento'} onChange={() => setModoData('vencimento')} />
                      No vencimento da fatura:
                      <input type="date" className="data-inline" value={vencimento} aria-label="Data de vencimento da fatura"
                        onChange={(e) => { setVencimento(e.target.value); setModoData('vencimento') }} />
                    </label>
                    <label className="caixa">
                      <input type="radio" name="modoData" checked={modoData === 'arquivo'} onChange={() => setModoData('arquivo')} />
                      Na data que veio no arquivo (data da compra)
                    </label>
                    <p className="nota">
                      <b>Mês da fatura</b> (recomendado): cada compra mantém a data, e o que veio com data de meses anteriores (como as parcelas, que o Nubank data no dia de abertura) vai para o dia 1 do mês escolhido.
                      <b> Vencimento</b>: tudo no dia em que você paga. <b>Data do arquivo</b>: exatamente como veio — parcelas podem cair no mês anterior.
                    </p>
                  </fieldset>
                )}

                {qtdParcelas > 0 && (
                  <label className="caixa">
                    <input type="checkbox" checked={programar} onChange={(e) => setProgramar(e.target.checked)} />
                    Programar as parcelas restantes nos próximos meses
                    {futuras.length > 0 && <span className="nota">(+{futuras.length} parcelas, {brl(totais.futuras)})</span>}
                  </label>
                )}
              </div>

              {contaCartao && cartao && (
                <p className="aviso aviso-alerta">
                  Você tem “{contaCartao.nome}” ({brl(contaCartao.valor)}) a pagar no planejamento. Os itens desta fatura já entram como despesas —
                  para não contar duas vezes, exclua essa conta do planejamento depois de importar.
                </p>
              )}

              <label className="caixa">
                <input type="checkbox" checked={todasMarcadas} disabled={!disponiveis.length}
                  onChange={(e) => setLinhas((ls) => ls.map((l) => (bloqueada(l) ? l : { ...l, marcada: e.target.checked })))} />
                Selecionar todas ({disponiveis.length})
              </label>

              <ul className="linhas-extrato">
                {linhas.map((l, i) => (
                  <li key={l.chaveArquivo} className={bloqueada(l) ? 'linha-extrato ja' : l.marcada ? 'linha-extrato' : 'linha-extrato desmarcada'}>
                    <input type="checkbox" aria-label={`Importar ${l.descricao}`} checked={l.marcada} disabled={bloqueada(l)}
                      onChange={(e) => mudar(i, { marcada: e.target.checked })} />
                    <div className="le-texto">
                      <input className="nome-inline" value={l.descricao} maxLength={120} aria-label="Descrição"
                        onChange={(e) => mudar(i, { descricao: e.target.value })} disabled={bloqueada(l)} />
                      <span className="nota">
                        {diaMes(l.data)}
                        {!bloqueada(l) && dataEfetiva(l) !== l.data && <> → lança em {diaMes(dataEfetiva(l))}</>}
                        {l.parcela && <span className="etiqueta etiqueta-pendente mini">parcela {l.parcela.atual}/{l.parcela.total}</span>}
                        {l.situacao !== 'novo' && <span className={l.situacao === 'importado' ? 'etiqueta etiqueta-pago mini' : 'etiqueta etiqueta-atrasado mini'}>{l.situacao === 'importado' && l.parcela ? 'parcela já cadastrada' : ROTULO_SITUACAO[l.situacao]}</span>}
                        {l.detalhe && <span className="detalhe"> · {l.detalhe}</span>}
                      </span>
                    </div>
                    <span className={l.tipo === 'receita' ? 'item-valor cor-receita' : 'item-valor'}>{l.tipo === 'receita' ? '+ ' : '− '}{brl(l.valor)}</span>
                    <select className="le-categoria" aria-label="Categoria" value={l.categoria_id} disabled={bloqueada(l)}
                      onChange={(e) => mudar(i, { categoria_id: e.target.value })}>
                      <option value="">Sem categoria</option>
                      {categorias.filter((c) => c.tipo === l.tipo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {linhas.length > 0 && (
          <div className="janela-rodape">
            {resultado?.erro && <p className="aviso aviso-erro" role="alert">{resultado.erro}</p>}
            {resultado && !resultado.erro && <p className="aviso aviso-ok" role="status">{resultado.gravadas} lançamentos gravados (inclui parcelas programadas).</p>}
            <div className="linha-entre">
              <span className="nota">
                {marcadas.length} selecionados · saídas {brl(totais.saidas)} · entradas {brl(totais.entradas)}
                {futuras.length > 0 && ` · +${futuras.length} parcelas futuras`}
              </span>
              <button className="botao botao-primario" disabled={!marcadas.length || gravando || (cartao && modoData === 'vencimento' && !vencimento) || (cartao && modoData === 'mes' && !mesFatura)} onClick={importar}>
                {gravando ? 'Importando…' : `Importar ${marcadas.length}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
