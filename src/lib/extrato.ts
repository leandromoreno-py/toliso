/**
 * Leitura de extratos bancários (OFX e CSV) no próprio navegador.
 * Nada é enviado para fora: o arquivo é lido aqui e só as linhas
 * escolhidas viram lançamentos no Supabase.
 */

export interface LinhaExtrato {
  /** identificador estável da transação, para não importar duas vezes */
  chave: string
  data: string // AAAA-MM-DD
  descricao: string
  /** positivo = entrou dinheiro (receita); negativo = saiu (despesa) */
  valor: number
}

export interface ResultadoLeitura {
  formato: 'ofx' | 'csv'
  linhas: LinhaExtrato[]
  /** só CSV: colunas encontradas e a escolha feita */
  csv?: { cabecalho: string[]; mapa: MapaCsv; amostra: string[][] }
  avisos: string[]
}

export interface MapaCsv {
  data: number
  descricao: number
  /** coluna extra de descrição (ex.: "Histórico" + "Descrição" no Inter) */
  descricao2?: number
  valor: number
  /** colunas separadas de entrada/saída (alguns bancos) */
  credito?: number
  debito?: number
  /** fatura de cartão: valores positivos são gastos */
  positivoEhGasto: boolean
}

// ---------------------------------------------------------------------------
// Texto: descobre a codificação (bancos brasileiros usam muito Windows-1252)

export function decodificar(bytes: ArrayBuffer): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  const pareceLatin1 = /CHARSET:\s*1252|ENCODING:\s*USASCII|charset=iso-8859-1/i.test(utf8.slice(0, 600))
  if (pareceLatin1 || utf8.includes('�')) {
    try { return new TextDecoder('windows-1252').decode(bytes) } catch { /* sem suporte */ }
  }
  return utf8.replace(/^﻿/, '')
}

// ---------------------------------------------------------------------------
// Números e datas no formato brasileiro ou internacional

export function lerNumero(bruto: string): number {
  let s = bruto.trim().replace(/R\$|\s| /g, '')
  if (!s) return NaN
  let negativo = false
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1) }
  if (s.endsWith('-')) { negativo = true; s = s.slice(0, -1) }
  if (/[DC]$/i.test(s)) { negativo = /D$/i.test(s); s = s.slice(0, -1) } // "123,45 D"
  if (s.startsWith('-')) { negativo = !negativo; s = s.slice(1) }
  if (s.startsWith('+')) s = s.slice(1)
  const virgula = s.lastIndexOf(','), ponto = s.lastIndexOf('.')
  if (virgula > ponto) s = s.replace(/\./g, '').replace(',', '.') // 1.234,56
  else s = s.replace(/,/g, '') // 1,234.56
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN
  const n = Number(s)
  return negativo ? -n : n
}

export function lerData(bruto: string): string | null {
  const s = bruto.trim()
  let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/) // 2026-12-09 ou 20261209 (OFX)
  if (m) return valida(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/) // 09/12/2026
  if (m) {
    const ano = m[3].length === 2 ? 2000 + +m[3] : +m[3]
    return valida(ano, +m[2], +m[1])
  }
  return null
}

function valida(a: number, m: number, d: number) {
  const dt = new Date(a, m - 1, d)
  if (dt.getFullYear() !== a || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

const limpar = (s: string) => s.replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------------------
// OFX (Itaú, Bradesco, BB, Caixa, Santander, Inter, Nubank, C6...)

export function lerOfx(texto: string): LinhaExtrato[] {
  const linhas: LinhaExtrato[] = []
  const conta = (texto.match(/<ACCTID>([^<\r\n]+)/i)?.[1] ?? '').trim()
  const blocos = texto.split(/<STMTTRN>/i).slice(1)
  const vistos = new Map<string, number>()
  for (const b of blocos) {
    const corpo = b.split(/<\/STMTTRN>/i)[0]
    const tag = (nome: string) => corpo.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'))?.[1]?.trim() ?? ''
    const data = lerData(tag('DTPOSTED'))
    const valor = lerNumero(tag('TRNAMT'))
    if (!data || !Number.isFinite(valor) || valor === 0) continue
    const memo = tag('MEMO'), nome = tag('NAME')
    const descricao = limpar(memo && nome && !memo.includes(nome) ? `${nome} ${memo}` : memo || nome || tag('TRNTYPE') || 'Sem descrição')
    const fitid = tag('FITID')
    let chave = fitid ? `ofx:${conta}:${fitid}` : `ofx:${conta}:${data}:${valor}:${descricao}`
    const n = (vistos.get(chave) ?? 0) + 1
    vistos.set(chave, n)
    if (n > 1) chave += `#${n}`
    linhas.push({ chave, data, descricao, valor })
  }
  return linhas
}

// ---------------------------------------------------------------------------
// CSV (Nubank, Inter, C6, planilhas exportadas...)

export function separarCsv(texto: string): string[][] {
  const primeira = texto.split(/\r?\n/).find((l) => l.trim()) ?? ''
  const cont = (c: string) => primeira.split(c).length
  const sep = [';', ',', '\t'].sort((a, b) => cont(b) - cont(a))[0]
  const linhas: string[][] = []
  let campo = '', linha: string[] = [], aspas = false
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]
    if (aspas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++ }
      else if (ch === '"') aspas = false
      else campo += ch
    } else if (ch === '"') aspas = true
    else if (ch === sep) { linha.push(campo); campo = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++
      linha.push(campo); campo = ''
      if (linha.some((c) => c.trim())) linhas.push(linha.map((c) => c.trim()))
      linha = []
    } else campo += ch
  }
  linha.push(campo)
  if (linha.some((c) => c.trim())) linhas.push(linha.map((c) => c.trim()))
  return linhas
}

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Acha a linha de cabeçalho (alguns bancos põem informações antes da tabela). */
function acharCabecalho(t: string[][]): number {
  for (let i = 0; i < Math.min(t.length, 15); i++) {
    const l = t[i].map(sem)
    if (l.some((c) => /^data|date/.test(c)) && l.some((c) => /valor|amount|quantia|credito|debito/.test(c))) return i
  }
  return 0
}

export function adivinharMapa(cab: string[]): MapaCsv {
  const c = cab.map(sem)
  const achar = (...padroes: RegExp[]) => {
    for (const p of padroes) { const i = c.findIndex((x) => p.test(x)); if (i >= 0) return i }
    return -1
  }
  const data = achar(/^data( do)? lanc/, /^data$/, /^date$/, /data/, /date/)
  const descricao = achar(/^descri/, /^title$/, /historico/, /lancamento$/, /estabelecimento/, /memo/, /detalhe/, /title|descr/)
  const valor = achar(/^valor( \(r\$\))?$/, /^amount$/, /^valor/, /quantia/, /amount/)
  const credito = achar(/^(credito|entrada)/)
  const debito = achar(/^(debito|saida)/)
  // Fatura do Nubank: "date,title,amount" com gastos positivos
  const positivoEhGasto = c.includes('title') && c.includes('amount')
  const historico = c.findIndex((x) => /historico/.test(x))
  return {
    data: Math.max(0, data),
    descricao: descricao >= 0 ? descricao : Math.min(1, cab.length - 1),
    descricao2: historico >= 0 && historico !== descricao ? historico : undefined,
    valor: valor >= 0 ? valor : Math.min(2, cab.length - 1),
    credito: valor < 0 && credito >= 0 ? credito : undefined,
    debito: valor < 0 && debito >= 0 ? debito : undefined,
    positivoEhGasto,
  }
}

export function linhasDoCsv(tabela: string[][], inicio: number, mapa: MapaCsv): LinhaExtrato[] {
  const out: LinhaExtrato[] = []
  const vistos = new Map<string, number>()
  for (const l of tabela.slice(inicio + 1)) {
    const data = lerData(l[mapa.data] ?? '')
    if (!data) continue
    let valor: number
    if (mapa.credito !== undefined || mapa.debito !== undefined) {
      const cr = lerNumero(l[mapa.credito ?? -1] ?? '') || 0
      const db = lerNumero(l[mapa.debito ?? -1] ?? '') || 0
      valor = Math.abs(cr) - Math.abs(db)
    } else {
      valor = lerNumero(l[mapa.valor] ?? '')
      if (mapa.positivoEhGasto) valor = -valor
    }
    const partes = [mapa.descricao2 !== undefined ? l[mapa.descricao2] : '', l[mapa.descricao]].map((x) => limpar(x ?? '')).filter(Boolean)
    const descricao = partes.join(' · ') || 'Sem descrição'
    if (!Number.isFinite(valor) || valor === 0) continue
    if (/^saldo( do dia| anterior| final|$)/i.test(sem(descricao))) continue
    let chave = `csv:${data}:${valor.toFixed(2)}:${sem(descricao)}`
    const n = (vistos.get(chave) ?? 0) + 1
    vistos.set(chave, n)
    if (n > 1) chave += `#${n}`
    out.push({ chave, data, descricao, valor })
  }
  return out
}

export function lerExtrato(texto: string, mapaManual?: MapaCsv): ResultadoLeitura {
  const avisos: string[] = []
  if (/<OFX>|OFXHEADER/i.test(texto)) {
    const linhas = lerOfx(texto)
    if (!linhas.length) avisos.push('Nenhuma transação encontrada no arquivo OFX.')
    return { formato: 'ofx', linhas, avisos }
  }
  const tabela = separarCsv(texto)
  if (tabela.length < 2) return { formato: 'csv', linhas: [], avisos: ['O arquivo não parece ser um extrato (OFX ou CSV).'] }
  const i = acharCabecalho(tabela)
  const cabecalho = tabela[i]
  const mapa = mapaManual ?? adivinharMapa(cabecalho)
  const linhas = linhasDoCsv(tabela, i, mapa)
  if (!linhas.length) avisos.push('Não encontrei transações. Confira abaixo quais colunas são data, descrição e valor.')
  return { formato: 'csv', linhas, csv: { cabecalho, mapa, amostra: tabela.slice(i + 1, i + 4) }, avisos }
}

// ---------------------------------------------------------------------------
// Sugestão de categoria pela descrição

const REGRAS: [RegExp, string][] = [
  [/uber|99 ?(app|pop|taxi)|cabify|posto|combust|shell|ipiranga|petrobras|estaciona|pedagio|sem parar|veloe|metro|onibus|bilhete/, 'Transporte'],
  [/ifood|rappi|mercado|supermerc|atacad|assai|carrefour|padaria|restaurante|lanchonete|bar |burger|pizza|acai|hortifruti|acougue|food/, 'Alimentação'],
  [/farmacia|drogaria|droga|raia|pague menos|hospital|clinica|laborat|unimed|hapvida|amil|dentista|medic/, 'Saúde'],
  [/aluguel|condominio|imobiliaria/, 'Moradia'],
  [/energia|enel|equatorial|coelce|cemig|light|copel|agua|cagece|sabesp|compesa|internet|claro|vivo|tim |oi |net |gas |boleto|fatura/, 'Contas'],
  [/netflix|spotify|disney|prime video|hbo|max|youtube|cinema|ingresso|steam|playstation|xbox|viagem|hotel|airbnb/, 'Lazer'],
  [/salario|pagamento de salario|folha|proventos|vencimento/, 'Salário'],
]

export function sugerirCategoria(descricao: string, tipo: 'despesa' | 'receita', categorias: { id: string; nome: string; tipo: string }[],
  historico: Map<string, string>): string | null {
  const d = sem(descricao)
  const doHistorico = historico.get(`${tipo}:${d}`)
  if (doHistorico && categorias.some((c) => c.id === doHistorico)) return doHistorico
  // lojas online: não confundir "Mercado Livre" com mercado (alimentação)
  if (/mercado ?livre|mercadolivre|mercadopago|shopee|amazon|magalu|magazine|aliexpress|shein|americanas|casas bahia/.test(d)) {
    const c = categorias.find((x) => x.tipo === tipo && /^compras/.test(sem(x.nome)))
      ?? categorias.find((x) => x.tipo === tipo && sem(x.nome) === 'outros')
    return c?.id ?? null
  }
  for (const [re, nome] of REGRAS) {
    if (re.test(d)) {
      const c = categorias.find((x) => x.tipo === tipo && sem(x.nome) === sem(nome))
      if (c) return c.id
    }
  }
  const outros = categorias.find((x) => x.tipo === tipo && sem(x.nome) === 'outros')
  return outros?.id ?? null
}

export const normalizarDescricao = sem

/** Linhas que normalmente não são gasto nem receita de verdade (pagamento da própria fatura, aplicação/resgate). */
export function provavelmenteIgnorar(descricao: string, tipo?: 'despesa' | 'receita'): boolean {
  const d = sem(descricao)
  if (/pagamento (recebido|de fatura|da fatura)|pgto fatura|pagto fatura|aplicacao|resgate|rdb|cdb|transf.* mesma titularidade|entre contas/.test(d)) return true
  // crédito que o cartão lança quando você parcela a fatura / estornos internos: não é receita de verdade
  if (tipo === 'receita' && /parcelamento|estorno|ajuste|credito de (parcelamento|fatura)|iof/.test(d)) return true
  return false
}

// ---------------------------------------------------------------------------
// Parcelas ("Loja X - Parcela 3/4", "iFood - NuPay - 3/3", "Compra 02/10")

export interface InfoParcela { base: string; atual: number; total: number }

export function lerParcela(descricao: string): InfoParcela | null {
  const m = descricao.match(/^(.*?)(?:\s*[-–]\s*|\s+)(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\s*\)?\s*$/i)
  if (!m) return null
  const atual = Number(m[2]), total = Number(m[3])
  if (!(total >= 2 && atual >= 1 && atual <= total && total <= 72)) return null
  const base = m[1].replace(/\s*[-–(]\s*$/, '').trim()
  if (!base) return null
  return { base, atual, total }
}

/** Mesma parcela, em qualquer fatura (o valor vai em centavos para conferência com tolerância). */
export function chaveParcela(p: InfoParcela, n: number, valorAbs: number) {
  return `parc:${sem(p.base)}:${p.total}:${n}:${Math.round(valorAbs * 100)}`
}

/** Identifica a compra parcelada (todas as parcelas compartilham). */
export function grupoParcela(p: InfoParcela, valorAbs: number) {
  return `parc:${sem(p.base)}:${p.total}:${Math.round(valorAbs)}`
}

/** Procura a parcela n entre chaves existentes, aceitando diferença de até R$ 1 (arredondamento das parcelas). */
export function acharParcela(chaves: Iterable<string>, p: InfoParcela, n: number, valorAbs: number): string | null {
  const prefixo = `parc:${sem(p.base)}:${p.total}:${n}:`
  const cent = Math.round(valorAbs * 100)
  for (const c of chaves) {
    if (typeof c === 'string' && c.startsWith(prefixo) && Math.abs(Number(c.slice(prefixo.length)) - cent) <= 100) return c
  }
  return null
}

/** Soma meses mantendo o dia (ou o último dia do mês, se não existir: 31/01 + 1 mês = 28/02). */
export function somarMeses(dataIso: string, meses: number): string {
  const [a, m, d] = dataIso.split('-').map(Number)
  const alvo = new Date(a, m - 1 + meses, 1)
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate()
  const dia = Math.min(d, ultimo)
  return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

export const diasEntre = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000)
