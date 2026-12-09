import { useEffect, useState } from 'react'

export type Tema = 'claro' | 'escuro'
export type Layout = 'computador' | 'celular'

const ler = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const gravar = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } }

const telaPequena = () => window.matchMedia('(max-width: 720px)').matches

export function usePreferencias() {
  const [tema, setTema] = useState<Tema>(() => {
    const salvo = ler('toliso.tema') as Tema | null
    if (salvo) return salvo
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'
  })

  // Layout: segue o tamanho da tela até o usuário escolher manualmente no ícone.
  const [layoutEscolhido, setLayoutEscolhido] = useState<Layout | null>(() => ler('toliso.layout') as Layout | null)
  const [pequena, setPequena] = useState(telaPequena)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 720px)')
    const on = () => setPequena(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = tema
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'escuro' ? '#0E1013' : '#F4F5F7')
  }, [tema])

  const layout: Layout = layoutEscolhido ?? (pequena ? 'celular' : 'computador')

  return {
    tema,
    alternarTema: () => setTema((t) => {
      const novo = t === 'escuro' ? 'claro' : 'escuro'
      gravar('toliso.tema', novo)
      return novo
    }),
    layout,
    escolherLayout: (l: Layout) => { gravar('toliso.layout', l); setLayoutEscolhido(l) },
  }
}
