import { nomeMes, somaMeses } from '../lib/format'
import type { Layout, Tema } from '../hooks/usePreferencias'
import { IconeCelular, IconeComputador, IconeLua, IconeSair, IconeSeta, IconeSol } from './Icones'

interface Props {
  mes: Date
  setMes: (d: Date) => void
  tema: Tema
  alternarTema: () => void
  layout: Layout
  escolherLayout: (l: Layout) => void
  sair: () => void
}

export function Cabecalho({ mes, setMes, tema, alternarTema, layout, escolherLayout, sair }: Props) {
  const celular = layout === 'celular'
  return (
    <header className="cabecalho">
      <div className="cabecalho-titulo">
        <div className="seletor-mes">
          <button className="icone-botao pequeno" aria-label="Mês anterior" onClick={() => setMes(somaMeses(mes, -1))}><IconeSeta dir="esq" width={16} height={16} /></button>
          <span className="sobretitulo">{nomeMes(mes)}</span>
          <button className="icone-botao pequeno" aria-label="Próximo mês" onClick={() => setMes(somaMeses(mes, 1))}><IconeSeta dir="dir" width={16} height={16} /></button>
        </div>
        <h1 className="titulo">Minhas finanças</h1>
      </div>

      <div className="cabecalho-acoes">
        {!celular && (
          <nav aria-label="Seções" className="pilulas">
            <a href="#graficos" className="pilula ativa">Visão geral</a>
            <a href="#lancar" className="pilula">Lançamentos</a>
            <a href="#planejamento" className="pilula">Planejamento</a>
          </nav>
        )}
        <div role="group" aria-label="Layout" className="segmento">
          <button aria-label="Layout de computador" aria-pressed={!celular} onClick={() => escolherLayout('computador')}><IconeComputador /></button>
          <button aria-label="Layout de celular" aria-pressed={celular} onClick={() => escolherLayout('celular')}><IconeCelular /></button>
        </div>
        <button className="icone-botao" onClick={alternarTema} aria-label={tema === 'escuro' ? 'Ativar modo claro' : 'Ativar modo noturno'}>
          {tema === 'escuro' ? <IconeSol /> : <IconeLua />}
        </button>
        <button className="icone-botao" onClick={sair} aria-label="Sair"><IconeSair /></button>
      </div>
    </header>
  )
}
