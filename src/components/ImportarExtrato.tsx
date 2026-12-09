import { useEffect, useMemo, useRef, useState } from 'react'
import { brl, diaMes } from '../lib/format'
import { decodificar, lerExtrato, provavelmenteIgnorar, sugerirCategoria, type MapaCsv, type ResultadoLeitura } from '../lib/extrato'
import { FORMAS, type Categoria, type FormaPagamento, type Tipo } from '../lib/types'
import type { Financas } from '../hooks/useFinancas'

interface Linha {
  chave: string
  data: string
  descricao: string
  valor: number // sempre positivo
  tipo: Tipo
  categoria_id: string
  marcada: boolean
  jaImportada: boolean
}

interface Props {
  categorias: Categoria[]
  f: Pick<Financas, 'importarLancamentos' | 'chavesJaImportadas' | 'historicoCategorias'>
  fechar: () => void
}

export function ImportarExtrato({ categorias, f, fechar }: Props) {
  const [texto, setTexto] = useState<string | null>(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [leitura, setLeitura] = useState<ResultadoLeitura | null>(null)
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [forma, setForma] = useState<FormaPagamento>('debito')
  const [lendo, setLendo] = useState(false)
  const [gravando, setGravando] = useState(false)
  const [resultado, setResultado] = useState<{ gravadas: number; erro?: string } | null>(null)
  const dialogo = useRef<HTMLDivElement>(null)

  // fecha com Esc e leva o foco para a janela
  useEffect(() => {
    dialogo.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !gravando) fechar() }
    window.addEventListener('keydown', tecla)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', tecla); document.body.style.overflow = '' }
  }, [fechar, gravando])

  async function processar(t: string, mapa?: MapaCsv) {
    setLendo(true)
    try {
    const r = lerExtrato(t, mapa)
    setLeitura(r)
    if (!mapa) setForma(r.csv?.mapa.positivoEhGasto ? 'credito' : 'debito')
    const [ja, hist] = await Promise.all([f.chavesJaImportadas(r.linhas.map((l) => l.chave)), f.historicoCategorias()])
    setLinhas(r.linhas.map((l) => {
      const tipo: Tipo = l.valor > 0 ? 'receita' : 'despesa'
      const jaImportada = ja.has(l.chave)
      return {
        chave: l.chave, data: l.data, descricao: l.descricao.slice(0, 120), valor: Math.abs(l.valor), tipo,
        categoria_id: sugerirCategoria(l.descricao, tipo, categorias, hist) ?? '',
        jaImportada, marcada: !jaImportada && !provavelmenteIgnorar(l.descricao),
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
  const disponiveis = linhas.filter((l) => !l.jaImportada)
  const marcadas = linhas.filter((l) => l.marcada && !l.jaImportada)
  const todasMarcadas = disponiveis.length > 0 && marcadas.length === disponiveis.length
  const totais = useMemo(() => ({
    saidas: marcadas.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0),
    entradas: marcadas.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0),
  }), [marcadas])

  async function importar() {
    setGravando(true)
    let r: { gravadas: number; erro?: string }
    try {
      r = await f.importarLancamentos(marcadas.map((l) => ({
        tipo: l.tipo, descricao: l.descricao.trim() || 'Sem descrição', valor: Math.round(l.valor * 100) / 100, data: l.data,
        categoria_id: l.categoria_id || null, forma_pagamento: forma, importado_id: l.chave,
      })))
    } catch {
      r = { gravadas: 0, erro: 'Sem conexão com o servidor. Confira a internet e tente de novo — nada será duplicado.' }
    } finally {
      setGravando(false)
    }
    setResultado(r)
    if (!r.erro) setLinhas((ls) => ls.map((l) => (l.marcada ? { ...l, jaImportada: true, marcada: false } : l)))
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
              <div className="linha-entre barra-importar">
                <label className="caixa">
                  <input type="checkbox" checked={todasMarcadas} disabled={!disponiveis.length}
                    onChange={(e) => setLinhas((ls) => ls.map((l) => (l.jaImportada ? l : { ...l, marcada: e.target.checked })))} />
                  Selecionar todas ({disponiveis.length})
                </label>
                <label className="campo campo-inline">Forma de pagamento
                  <select value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
                    {FORMAS.map((x) => <option key={x.valor} value={x.valor}>{x.nome}</option>)}
                  </select>
                </label>
              </div>

              <ul className="linhas-extrato">
                {linhas.map((l, i) => (
                  <li key={l.chave} className={l.jaImportada ? 'linha-extrato ja' : l.marcada ? 'linha-extrato' : 'linha-extrato desmarcada'}>
                    <input type="checkbox" aria-label={`Importar ${l.descricao}`} checked={l.marcada} disabled={l.jaImportada}
                      onChange={(e) => mudar(i, { marcada: e.target.checked })} />
                    <div className="le-texto">
                      <input className="nome-inline" value={l.descricao} maxLength={120} aria-label="Descrição"
                        onChange={(e) => mudar(i, { descricao: e.target.value })} disabled={l.jaImportada} />
                      <span className="nota">{diaMes(l.data)}{l.jaImportada ? ' · já importado' : ''}</span>
                    </div>
                    <span className={l.tipo === 'receita' ? 'item-valor cor-receita' : 'item-valor'}>{l.tipo === 'receita' ? '+ ' : '− '}{brl(l.valor)}</span>
                    <select className="le-categoria" aria-label="Categoria" value={l.categoria_id} disabled={l.jaImportada}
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
            {resultado && !resultado.erro && <p className="aviso aviso-ok" role="status">{resultado.gravadas} lançamentos importados.</p>}
            <div className="linha-entre">
              <span className="nota">{marcadas.length} selecionados · saídas {brl(totais.saidas)} · entradas {brl(totais.entradas)}</span>
              <button className="botao botao-primario" disabled={!marcadas.length || gravando} onClick={importar}>
                {gravando ? 'Importando…' : `Importar ${marcadas.length}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
