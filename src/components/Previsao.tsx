import { Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { brl } from '../lib/format'

export interface PontoSaldo { dia: number; real: number | null; previsto: number | null }

export interface DadosPrevisao {
  saldoAnterior: number
  saldoAtual: number
  receitasLancadas: number
  despesasLancadas: number
  aReceber: number
  aPagar: number
  qtdReceber: number
  qtdPagar: number
  previsto: number
  menor: { valor: number; dia: number }
  pontos: PontoSaldo[]
  rotuloAtual: string
}

const abreviar = (v: number) => {
  const a = Math.abs(v)
  const t = a >= 1e6 ? `${(a / 1e6).toFixed(1)}mi` : a >= 1e3 ? `${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}mil` : `${Math.round(a)}`
  return (v < 0 ? '−' : '') + t.replace('.', ',')
}

export function Previsao({ d, compacto }: { d: DadosPrevisao; compacto: boolean }) {
  const negativo = d.previsto < 0
  return (
    <section className="cartao previsao" aria-labelledby="titulo-previsao">
      <div className="cartao-topo">
        <h2 className="subtitulo" id="titulo-previsao">Previsão de saldo</h2>
        <span className="nota">Conta tudo que está cadastrado, mesmo o que ainda não venceu</span>
      </div>

      <div className="previsao-grade">
        <div className="previsao-numeros">
          <div className="previsao-destaque">
            <span className="kpi-rotulo">Saldo previsto no fim do mês</span>
            <span className={negativo ? 'kpi-valor cor-despesa' : 'kpi-valor'}>{brl(d.previsto)}</span>
          </div>
          <dl className="conta-previsao">
            <div><dt>{d.rotuloAtual}</dt><dd>{brl(d.saldoAtual)}</dd></div>
            <div><dt>Saldo dos meses anteriores</dt><dd className="suave">{brl(d.saldoAnterior)}</dd></div>
            <div><dt>Receitas lançadas no mês</dt><dd className="cor-receita">+ {brl(d.receitasLancadas)}</dd></div>
            <div><dt>Despesas lançadas no mês</dt><dd>− {brl(d.despesasLancadas)}</dd></div>
            <div><dt>A receber ({d.qtdReceber})</dt><dd className="cor-receita">+ {brl(d.aReceber)}</dd></div>
            <div><dt>A pagar ({d.qtdPagar})</dt><dd>− {brl(d.aPagar)}</dd></div>
            <div className="total"><dt>Previsto</dt><dd>{brl(d.previsto)}</dd></div>
          </dl>
          {d.menor.valor < 0 && (
            <p className="aviso aviso-erro">O saldo pode ficar negativo por volta do dia {d.menor.dia} ({brl(d.menor.valor)}).</p>
          )}
        </div>

        <div className="previsao-grafico" role="img"
          aria-label={`Evolução do saldo no mês: linha cheia é o realizado, tracejada é a previsão, terminando em ${brl(d.previsto)}`}
          style={{ height: compacto ? 180 : 240 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={d.pontos} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <XAxis dataKey="dia" tickLine={false} axisLine={{ stroke: 'var(--borda)' }} tick={{ fill: 'var(--suave)', fontSize: 12 }} interval={compacto ? 6 : 3} />
              <YAxis domain={['auto', 'auto']} width={compacto ? 44 : 56} tickLine={false} axisLine={false}
                tick={{ fill: 'var(--suave)', fontSize: 11 }} tickFormatter={(v: number) => abreviar(v)} />
              <ReferenceLine y={0} stroke="var(--borda)" />
              <Tooltip labelFormatter={(x) => `Dia ${x}`}
                formatter={(v, nome) => [brl(Number(v)), nome === 'real' ? 'Saldo' : 'Previsto']}
                contentStyle={{ background: 'var(--superficie)', border: '1px solid var(--borda)', borderRadius: 10, color: 'var(--tinta)' }} />
              <Line type="stepAfter" dataKey="real" stroke="var(--barra)" strokeWidth={2.5} dot={false} connectNulls={false} isAnimationActive={false} />
              <Line type="stepAfter" dataKey="previsto" stroke="var(--barra)" strokeWidth={2} strokeDasharray="6 5" dot={false} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  )
}
