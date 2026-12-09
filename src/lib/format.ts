const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export const brl = (n: number) => fmtBRL.format(n)

/** Aceita "1.234,56", "1234,56", "1234.56" ou "1234". Devolve NaN se inválido. */
export function lerValor(txt: string): number {
  const s = txt.trim().replace(/\s|R\$/g, '')
  if (!s) return NaN
  const normal = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  return /^\d+(\.\d{1,2})?$/.test(normal) ? Number(normal) : NaN
}

/** Data local em AAAA-MM-DD (sem conversão para UTC). */
export function iso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function deIso(s: string): Date {
  const [a, m, d] = s.split('-').map(Number)
  return new Date(a, m - 1, d)
}

export const hojeIso = () => iso(new Date())

export function inicioMes(d: Date) { return new Date(d.getFullYear(), d.getMonth(), 1) }
export function fimMes(d: Date) { return new Date(d.getFullYear(), d.getMonth() + 1, 0) }
export function somaMeses(d: Date, n: number) { return new Date(d.getFullYear(), d.getMonth() + n, 1) }

const fmtMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
export const nomeMes = (d: Date) => {
  const s = fmtMes.format(d).replace(' de ', ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const fmtDiaMes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' })
export const diaMes = (s: string) => fmtDiaMes.format(deIso(s)).replace('.', '')
