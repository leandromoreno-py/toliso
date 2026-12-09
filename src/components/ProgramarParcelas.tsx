import { useState } from 'react'
import { brl, diaMes } from '../lib/format'
import { acharParcela, chaveParcela, lerParcela, normalizarDescricao, somarMeses, type InfoParcela } from '../lib/extrato'
import type { FormaPagamento, Lancamento, Tipo } from '../lib/types'
import type { Financas } from '../hooks/useFinancas'
import { Confirmar } from './Confirmar'

interface Plano {
  l: Lancamento
  p: InfoParcela
  chaveAtual?: string // nova chave para o lançamento existente (se ainda não tiver)
  novas: { tipo: Tipo; descricao: string; valor: number; data: string; categoria_id: string | null; forma_pagamento: FormaPagamento; importado_id: string }[]
}

interface Props {
  lancamentos: Lancamento[]
  f: Pick<Financas, 'dadosConferencia' | 'programarParcelas'>
}

/** Procura lançamentos parcelados do mês (ex.: "Loja - Parcela 3/6") e programa as parcelas que ainda faltam. */
export function ProgramarParcelas({ lancamentos, f }: Props) {
  const [planos, setPlanos] = useState<Plano[] | null>(null)
  const [analisando, setAnalisando] = useState(false)
  const [gravando, setGravando] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)

  const parcelados = lancamentos.filter((l) => { const p = lerParcela(l.descricao); return p && p.atual < p.total })

  async function analisar() {
    setAnalisando(true); setMsg(null)
    try {
      const datas = parcelados.map((l) => l.data).sort()
      const { existentes, chavesParcelas } = await f.dadosConferencia(datas[0], somarMeses(datas[datas.length - 1], 72))
      const out: Plano[] = []
      for (const l of parcelados) {
        const p = lerParcela(l.descricao)!
        // a parcela n já existe? (programada antes, importada de outra fatura ou lançada à mão)
        const existe = (n: number) => acharParcela(chavesParcelas, p, n, l.valor) || existentes.some((e) => {
          const q = lerParcela(e.descricao)
          return e.id !== l.id && e.tipo === l.tipo && q && q.atual === n && q.total === p.total &&
            normalizarDescricao(q.base) === normalizarDescricao(p.base) && Math.abs(e.valor - l.valor) <= 1
        })
        const novas: Plano['novas'] = []
        for (let n = p.atual + 1; n <= p.total; n++) {
          if (existe(n)) continue
          novas.push({
            tipo: l.tipo, descricao: `${p.base} - Parcela ${n}/${p.total}`.slice(0, 120), valor: l.valor,
            data: somarMeses(l.data, n - p.atual), categoria_id: l.categoria_id, forma_pagamento: l.forma_pagamento ?? 'credito',
            importado_id: chaveParcela(p, n, l.valor),
          })
        }
        const minhaChave = chaveParcela(p, p.atual, l.valor)
        const precisaChave = !l.conta_id && !l.importado_id?.startsWith('parc:') && !chavesParcelas.has(minhaChave)
        if (novas.length || precisaChave) out.push({ l, p, novas, chaveAtual: precisaChave ? minhaChave : undefined })
      }
      setPlanos(out)
      if (!out.some((x) => x.novas.length)) { setMsg({ ok: true, texto: 'Todas as parcelas restantes já estão programadas.' }); setPlanos(null) }
    } catch {
      setMsg({ ok: false, texto: 'Não consegui consultar o banco. Tente de novo.' })
    } finally {
      setAnalisando(false)
    }
  }

  async function confirmar() {
    if (!planos) return
    setGravando(true)
    const r = await f.programarParcelas(planos.map((x) => ({ atualizarId: x.chaveAtual ? x.l.id : undefined, chaveAtual: x.chaveAtual, novas: x.novas })))
    setGravando(false)
    setPlanos(null)
    setMsg(r.erro ? { ok: false, texto: r.erro } : { ok: true, texto: `${r.criadas} parcelas programadas nos próximos meses.` })
  }

  if (!parcelados.length) return null
  const total = planos?.reduce((a, x) => a + x.novas.length, 0) ?? 0
  const valorTotal = planos?.reduce((a, x) => a + x.novas.reduce((b, n) => b + n.valor, 0), 0) ?? 0

  return (
    <div className="programar-parcelas">
      <div className="linha-entre">
        <span className="nota">{parcelados.length} {parcelados.length === 1 ? 'lançamento parcelado' : 'lançamentos parcelados'} neste mês</span>
        <button className="botao botao-secundario" onClick={analisar} disabled={analisando}>
          {analisando ? 'Verificando…' : 'Programar parcelas restantes'}
        </button>
      </div>
      {msg && <p className={msg.ok ? 'aviso aviso-ok' : 'aviso aviso-erro'} role="status">{msg.texto}</p>}

      {planos && total > 0 && (
        <Confirmar titulo={`Programar ${total} parcelas?`} rotuloConfirmar={`Programar ${total}`} ocupado={gravando}
          confirmar={confirmar} cancelar={() => setPlanos(null)}>
          <p>Serão criados lançamentos programados nos próximos meses (total {brl(valorTotal)}):</p>
          <ul className="lista-plano">
            {planos.filter((x) => x.novas.length).map((x) => (
              <li key={x.l.id}>
                <span className="forte">{x.p.base}</span>
                <span className="nota">
                  {x.novas.length === 1 ? `parcela ${x.novas[0].descricao.match(/(\d+\/\d+)$/)?.[1]}` : `parcelas ${x.novas[0].descricao.match(/(\d+)\/\d+$/)?.[1]} a ${x.p.total}`}
                  {' · '}{brl(x.l.valor)}/mês · de {diaMes(x.novas[0].data)} a {diaMes(x.novas[x.novas.length - 1].data)}{x.novas[x.novas.length - 1].data.slice(0, 4) !== x.l.data.slice(0, 4) ? `/${x.novas[x.novas.length - 1].data.slice(2, 4)}` : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="nota">Parcelas que já existem não são criadas de novo. Quando a próxima fatura for importada, essas parcelas serão reconhecidas.</p>
        </Confirmar>
      )}
    </div>
  )
}
