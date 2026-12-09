import { brl } from '../lib/format'

interface Props {
  receitas: number
  despesas: number
  qtdReceitas: number
  mediaDiaria: number
  aPagar7: number
  qtdPendentes: number
}

export function Resumo({ receitas, despesas, qtdReceitas, mediaDiaria, aPagar7, qtdPendentes }: Props) {
  return (
    <section aria-label="Resumo do mês" className="resumo">
      <div className="kpi kpi-destaque">
        <span className="kpi-rotulo">Saldo do mês</span>
        <span className="kpi-valor">{brl(receitas - despesas)}</span>
        <span className="kpi-nota">Receitas − despesas</span>
      </div>
      <div className="kpi">
        <span className="kpi-rotulo">Receitas</span>
        <span className="kpi-valor cor-receita">{brl(receitas)}</span>
        <span className="kpi-nota">{qtdReceitas} {qtdReceitas === 1 ? 'recebimento' : 'recebimentos'}</span>
      </div>
      <div className="kpi">
        <span className="kpi-rotulo">Despesas</span>
        <span className="kpi-valor cor-despesa">{brl(despesas)}</span>
        <span className="kpi-nota">Média/dia {brl(mediaDiaria)}</span>
      </div>
      <div className="kpi">
        <span className="kpi-rotulo">A pagar em 7 dias</span>
        <span className="kpi-valor">{brl(aPagar7)}</span>
        <span className="kpi-nota">{qtdPendentes} {qtdPendentes === 1 ? 'conta pendente' : 'contas pendentes'}</span>
      </div>
    </section>
  )
}
