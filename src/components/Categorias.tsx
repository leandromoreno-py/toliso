import { useState } from 'react'
import type { Categoria, Tipo } from '../lib/types'
import { IconeLixo } from './Icones'
import type { CriarCategoria } from '../hooks/useFinancas'

/** Cores sugeridas: todas legíveis com texto branco e bem diferentes entre si. */
export const PALETA = ['#2F5BEA', '#E0662B', '#0E8A7A', '#7C5CDB', '#D14D8B', '#2F8F4E', '#8A6D1F', '#C23B3B', '#1F87B8', '#6B7280']

function SeletorCor({ cor, setCor }: { cor: string; setCor: (c: string) => void }) {
  return (
    <div className="paleta" role="radiogroup" aria-label="Cor">
      {PALETA.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={cor.toLowerCase() === c.toLowerCase()} aria-label={`Cor ${c}`}
          className="amostra" style={{ background: c }} onClick={() => setCor(c)} />
      ))}
      <label className="amostra amostra-livre" title="Escolher outra cor" style={{ background: PALETA.includes(cor) ? undefined : cor }}>
        <span className="sr">Outra cor</span>
        <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} />
      </label>
    </div>
  )
}

interface PickerProps {
  tipo: Tipo
  categorias: Categoria[]
  valor: string
  onChange: (id: string) => void
  criar: CriarCategoria
  rotulo?: string
}

/** Escolha de categoria por "fichas" coloridas + criação rápida. */
export function SeletorCategoria({ tipo, categorias, valor, onChange, criar, rotulo = 'Categoria' }: PickerProps) {
  const opcoes = categorias.filter((c) => c.tipo === tipo)
  const [criando, setCriando] = useState(false)
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState(() => PALETA[opcoes.length % PALETA.length])
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)

  async function salvar() {
    if (!nome.trim()) return
    setSalvando(true); setErro(null); setOk(null)
    const r = await criar({ nome: nome.trim(), tipo, cor })
    setSalvando(false)
    if (r.erro !== undefined || !r.id) { setErro(r.erro ?? "Não foi possível salvar."); return }
    onChange(r.id); setOk(`Categoria “${nome.trim()}” salva.`)
    setNome(''); setCriando(false); setCor(PALETA[(opcoes.length + 1) % PALETA.length])
  }

  return (
    <fieldset className="campo categoria-campo">
      <legend>{rotulo}</legend>
      <div className="fichas">
        {opcoes.map((c) => (
          <button key={c.id} type="button" className="ficha" aria-pressed={valor === c.id} onClick={() => onChange(c.id)}>
            <span className="bolinha" style={{ background: c.cor }} aria-hidden="true" />{c.nome}
          </button>
        ))}
        <button type="button" className="ficha ficha-nova" aria-expanded={criando} onClick={() => { setCriando(!criando); setErro(null); setOk(null) }}>
          {criando ? 'Cancelar' : '+ Nova'}
        </button>
      </div>
      {criando && (
        <div className="nova-categoria">
          <div className="linha-campos">
            <label className="campo">Nome da categoria
              <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} placeholder="Ex.: Pets" autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void salvar() } }} />
            </label>
          </div>
          <SeletorCor cor={cor} setCor={setCor} />
          {erro && <p className="aviso aviso-erro" role="alert">{erro}</p>}
          <div className="linha-entre">
            <span className="ficha previa" aria-hidden="true"><span className="bolinha" style={{ background: cor }} />{nome || 'Prévia'}</span>
            <button type="button" className="botao botao-primario pequeno" disabled={!nome.trim() || salvando} onClick={salvar}>
              {salvando ? 'Criando…' : 'Criar categoria'}
            </button>
          </div>
        </div>
      )}
      {ok && !criando && <p className="nota nota-ok" role="status">{ok}</p>}
    </fieldset>
  )
}

interface GerenciarProps {
  categorias: Categoria[]
  atualizar: (id: string, m: { nome?: string; cor?: string }) => Promise<boolean>
  excluir: (id: string) => Promise<boolean>
  criar: CriarCategoria
  fechar: () => void
}

/** Lista para renomear, trocar a cor ou excluir categorias. */
export function GerenciarCategorias({ categorias, atualizar, excluir, criar, fechar }: GerenciarProps) {
  const [tipo, setTipo] = useState<Tipo>('despesa')
  const [editando, setEditando] = useState<string | null>(null)
  const lista = categorias.filter((c) => c.tipo === tipo)

  return (
    <div className="gerenciar">
      <div className="linha-entre">
        <div role="group" aria-label="Tipo" className="alternador alternador-pequeno">
          <button type="button" aria-pressed={tipo === 'despesa'} onClick={() => setTipo('despesa')}>Despesas</button>
          <button type="button" aria-pressed={tipo === 'receita'} onClick={() => setTipo('receita')}>Receitas</button>
        </div>
        <button type="button" className="botao-link" onClick={fechar}>Concluir</button>
      </div>
      <ul className="itens">
        {lista.map((c) => (
          <li key={c.id} className="cat-edicao">
            <div className="item">
              <button type="button" className="bolinha bolinha-grande" style={{ background: c.cor }}
                aria-label={`Trocar a cor de ${c.nome}`} aria-expanded={editando === c.id}
                onClick={() => setEditando(editando === c.id ? null : c.id)} />
              <input className="nome-inline" defaultValue={c.nome} maxLength={40} aria-label={`Nome da categoria ${c.nome}`}
                onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.nome) void atualizar(c.id, { nome: v }); else e.target.value = c.nome }} />
              <button type="button" className="icone-botao pequeno discreto" aria-label={`Excluir ${c.nome}`}
                onClick={() => { if (confirm(`Excluir a categoria “${c.nome}”? Os lançamentos dela ficarão “Sem categoria”.`)) void excluir(c.id) }}>
                <IconeLixo />
              </button>
            </div>
            {editando === c.id && <SeletorCor cor={c.cor} setCor={(cor) => void atualizar(c.id, { cor })} />}
          </li>
        ))}
      </ul>
      <SeletorCategoria tipo={tipo} categorias={[]} valor="" onChange={() => {}} criar={criar} rotulo="Nova categoria" />
    </div>
  )
}
