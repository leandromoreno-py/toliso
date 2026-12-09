import { useState } from 'react'
import { brl } from '../lib/format'

export type ModoSaldo = 'atual' | 'previsto'

export interface Valores {
  receitas: number
  despesas: number
  qtdReceitas: number
  qtdDespesas: number
}

interface Props {
  atual: Valores
  previsto: Valores & { aReceber: number; aPagar: number }
  mediaDiaria: number
  aPagar7: number
  qtdPendentes: number
  rotuloAtual: string
}

const ler = () => { try { return localStorage.getItem('toliso.modoSaldo') as ModoSaldo | null } catch { return null } }

export function Resumo({ atual, previsto, mediaDiaria, aPagar7, qtdPendentes, rotuloAtual }: Props) {
  const [modo, setModoEstado] = useState<ModoSaldo>(() => ler() ?? 'atual')
  const setModo = (m: ModoSaldo) => { setModoEstado(m); try { localStorage.setItem('toliso.modoSaldo', m) } catch { /* ignore */ } }
  const v = modo === 'atual' ? atual : previsto
  const saldo = v.receitas - v.despesas
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

  return (
    <section aria-label="Resumo do mês" className="resumo-bloco">
      <div className="resumo-topo">
        <div role="group" aria-label="Mostrar saldo" className="alternador alternador-pequeno">
          <button type="button" aria-pressed={modo === 'atual'} onClick={() => setModo('atual')}>Saldo atual</button>
          <button type="button" aria-pressed={modo === 'previsto'} onClick={() => setModo('previsto')}>Saldo previsto</button>
        </div>
        <span className="nota">
          {modo === 'atual'
            ? `Só lançamentos que já aconteceram — ${rotuloAtual === 'Saldo hoje' ? 'até hoje' : rotuloAtual === 'Saldo no fim do mês' ? 'mês encerrado' : 'o mês ainda não começou'}`
            : 'Tudo do mês: lançamentos (inclusive programados) + contas a pagar e a receber'}
        </span>
      </div>

      <div className="resumo">
        <div className="kpi kpi-destaque">
          <span className="kpi-rotulo">{modo === 'atual' ? 'Saldo atual do mês' : 'Saldo previsto do mês'}</span>
          <span className="kpi-valor">{brl(saldo)}</span>
          <span className="kpi-nota">{modo === 'atual' ? 'Receitas atuais − despesas atuais' : 'Receitas previstas − despesas previstas'}</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">{modo === 'atual' ? 'Receitas atuais' : 'Receitas previstas'}</span>
          <span className="kpi-valor cor-receita">{brl(v.receitas)}</span>
          <span className="kpi-nota">
            {modo === 'atual'
              ? plural(v.qtdReceitas, 'recebimento', 'recebimentos')
              : `inclui ${brl(previsto.aReceber)} a receber`}
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">{modo === 'atual' ? 'Despesas atuais' : 'Despesas previstas'}</span>
          <span className="kpi-valor cor-despesa">{brl(v.despesas)}</span>
          <span className="kpi-nota">
            {modo === 'atual' ? `Média/dia ${brl(mediaDiaria)}` : `inclui ${brl(previsto.aPagar)} a pagar`}
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">A pagar em 7 dias</span>
          <span className="kpi-valor">{brl(aPagar7)}</span>
          <span className="kpi-nota">{plural(qtdPendentes, 'conta pendente', 'contas pendentes')}</span>
        </div>
      </div>
    </section>
  )
}
