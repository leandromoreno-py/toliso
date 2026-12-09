import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export function Login() {
  const [modo, setModo] = useState<'entrar' | 'criar'>('entrar')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'ok'; texto: string } | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setMsg(null)
    if (modo === 'entrar') {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
      if (error) setMsg({ tipo: 'erro', texto: traduzir(error.message) })
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password: senha,
        options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
      })
      if (error) setMsg({ tipo: 'erro', texto: traduzir(error.message) })
      else if (!data.session) setMsg({ tipo: 'ok', texto: 'Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre.' })
    }
    setEnviando(false)
  }

  return (
    <div className="login">
      <form className="cartao login-cartao" onSubmit={enviar}>
        <div>
          <span className="sobretitulo">Toliso</span>
          <h1 className="titulo">{modo === 'entrar' ? 'Entrar' : 'Criar conta'}</h1>
        </div>
        <label className="campo">E-mail
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="campo">Senha
          <input type="password" required minLength={6} autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
            value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {msg && <p className={msg.tipo === 'erro' ? 'aviso aviso-erro' : 'aviso aviso-ok'} role="status">{msg.texto}</p>}
        <button className="botao botao-primario" disabled={enviando}>
          {enviando ? 'Aguarde…' : modo === 'entrar' ? 'Entrar' : 'Criar conta'}
        </button>
        <button type="button" className="botao-link" onClick={() => { setModo(modo === 'entrar' ? 'criar' : 'entrar'); setMsg(null) }}>
          {modo === 'entrar' ? 'Não tem conta? Criar agora' : 'Já tem conta? Entrar'}
        </button>
      </form>
    </div>
  )
}

function traduzir(m: string) {
  if (/invalid login/i.test(m)) return 'E-mail ou senha incorretos.'
  if (/not confirmed/i.test(m)) return 'Confirme seu e-mail antes de entrar.'
  if (/already registered/i.test(m)) return 'Este e-mail já tem conta. Use “Entrar”.'
  if (/at least 6/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.'
  return m
}
