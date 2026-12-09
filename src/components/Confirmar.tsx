import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  titulo: string
  children: ReactNode
  rotuloConfirmar: string
  perigo?: boolean
  ocupado?: boolean
  confirmar: () => void
  cancelar: () => void
}

/** Janela de confirmação (no lugar do confirm() do navegador). */
export function Confirmar({ titulo, children, rotuloConfirmar, perigo, ocupado, confirmar, cancelar }: Props) {
  const botaoCancelar = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    botaoCancelar.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ocupado) cancelar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [cancelar, ocupado])

  return (
    <div className="sobreposicao" onMouseDown={(e) => { if (e.target === e.currentTarget && !ocupado) cancelar() }}>
      <div className="janela janela-pequena" role="alertdialog" aria-modal="true" aria-labelledby="titulo-confirmar">
        <div className="janela-corpo">
          <h2 className="subtitulo" id="titulo-confirmar">{titulo}</h2>
          <div className="confirmar-texto">{children}</div>
        </div>
        <div className="janela-rodape">
          <div className="acoes">
            <button ref={botaoCancelar} className="botao botao-secundario" onClick={cancelar} disabled={ocupado}>Cancelar</button>
            <button className={perigo ? 'botao botao-perigo' : 'botao botao-primario'} onClick={confirmar} disabled={ocupado}>
              {ocupado ? 'Aguarde…' : rotuloConfirmar}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
