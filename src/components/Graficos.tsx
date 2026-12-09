import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useState, type ReactNode } from 'react'
import { brl } from '../lib/format'

export interface Dia { dia: number; valor: number; hoje: boolean; futuro: boolean }

export function GraficoDiario({ dias, media, compacto }: { dias: Dia[]; media: number; compacto: boolean }) {
  return (
    <div className="cartao grafico">
      <div className="cartao-topo">
        <h2 className="subtitulo">Gasto por dia</h2>
        <span className="nota">Tracejado = média · barra forte = hoje</span>
      </div>
      <div role="img" aria-label="Gráfico de barras com o gasto de cada dia do mês" style={{ height: compacto ? 180 : 240 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dias} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} barCategoryGap={compacto ? 1 : 3}>
            <XAxis dataKey="dia" tickLine={false} axisLine={{ stroke: 'var(--borda)' }}
              tick={{ fill: 'var(--suave)', fontSize: 12 }} interval={compacto ? 6 : 1} />
            <YAxis hide />
            <Tooltip cursor={{ fill: 'var(--trilho)' }}
              formatter={(v) => [brl(Number(v)), 'Gasto']} labelFormatter={(d) => `Dia ${d}`}
              contentStyle={{ background: 'var(--superficie)', border: '1px solid var(--borda)', borderRadius: 10, color: 'var(--tinta)' }} />
            {media > 0 && <ReferenceLine y={media} stroke="var(--suave)" strokeDasharray="5 4" />}
            <Bar dataKey="valor" radius={[3, 3, 0, 0]} minPointSize={2}>
              {dias.map((d) => (
                <Cell key={d.dia} fill={d.hoje ? 'var(--barra-hoje)' : d.futuro ? 'var(--barra-futuro)' : 'var(--barra)'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export function PorCategoria({ itens, gerenciar }: { itens: { nome: string; valor: number; cor: string }[]; gerenciar: (fechar: () => void) => ReactNode }) {
  const max = Math.max(1, ...itens.map((i) => i.valor))
  const [editando, setEditando] = useState(false)
  if (editando) {
    return (
      <div className="cartao por-categoria">
        <h2 className="subtitulo">Categorias</h2>
        {gerenciar(() => setEditando(false))}
      </div>
    )
  }
  return (
    <div className="cartao por-categoria">
      <div className="cartao-topo">
        <h2 className="subtitulo">Por categoria</h2>
        <button className="botao-link" onClick={() => setEditando(true)}>Editar categorias</button>
      </div>
      {itens.length === 0 && <p className="vazio">Nenhuma despesa neste mês.</p>}
      {itens.map((i) => (
        <div key={i.nome} className="cat-linha">
          <div className="cat-topo"><span>{i.nome}</span><span className="suave">{brl(i.valor)}</span></div>
          <div className="trilho"><div className="trilho-barra" style={{ width: `${(i.valor / max) * 100}%`, background: i.cor }} /></div>
        </div>
      ))}
    </div>
  )
}
