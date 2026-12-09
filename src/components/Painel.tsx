import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { deIso, fimMes, hojeIso, inicioMes, iso } from '../lib/format'
import { useFinancas } from '../hooks/useFinancas'
import { usePreferencias } from '../hooks/usePreferencias'
import { Cabecalho } from './Cabecalho'
import { Resumo } from './Resumo'
import { GraficoDiario, PorCategoria, type Dia } from './Graficos'
import { NovoLancamento } from './Lancamentos'
import { ListaLancamentos } from './ListaLancamentos'
import { ProgramarParcelas } from './ProgramarParcelas'
import { Planejamento } from './Planejamento'
import { IconeCalendario, IconeInicio, IconeMais } from './Icones'
import { GerenciarCategorias } from './Categorias'
import { ImportarExtrato } from './ImportarExtrato'
import { Previsao, type DadosPrevisao, type PontoSaldo } from './Previsao'

type Aba = 'inicio' | 'lancar' | 'contas'

export function Painel() {
  const prefs = usePreferencias()
  const [mes, setMes] = useState(() => inicioMes(new Date()))
  const [aba, setAba] = useState<Aba>('inicio')
  const [importando, setImportando] = useState(false)
  const f = useFinancas(mes)
  const celular = prefs.layout === 'celular'

  const calc = useMemo(() => {
    const hoje = hojeIso()
    const ultimoDia = fimMes(mes).getDate()
    const mesAtual = iso(inicioMes(new Date())) === iso(mes)
    const mesFuturo = mes > new Date()
    const diaHoje = new Date().getDate()

    const despesas = f.lancamentos.filter((l) => l.tipo === 'despesa')
    const receitas = f.lancamentos.filter((l) => l.tipo === 'receita')
    const totDesp = despesas.reduce((a, l) => a + l.valor, 0)
    const totRec = receitas.reduce((a, l) => a + l.valor, 0)

    const porDia = Array.from({ length: ultimoDia }, () => 0)
    despesas.forEach((l) => { porDia[deIso(l.data).getDate() - 1] += l.valor })
    const dias: Dia[] = porDia.map((valor, i) => ({
      dia: i + 1, valor,
      hoje: mesAtual && i + 1 === diaHoje,
      futuro: mesFuturo || (mesAtual && i + 1 > diaHoje),
    }))
    const diasCorridos = mesFuturo ? 0 : mesAtual ? diaHoje : ultimoDia
    // "atual" = só lançamentos com data até hoje (os de data futura são programados)
    const ateHoje = (l: { data: string }) => !mesFuturo && l.data <= hoje
    const despAtuais = despesas.filter(ateHoje), recAtuais = receitas.filter(ateHoje)
    const totDespAtual = despAtuais.reduce((a, l) => a + l.valor, 0)
    const totRecAtual = recAtuais.reduce((a, l) => a + l.valor, 0)
    const media = diasCorridos ? totDespAtual / diasCorridos : 0

    const porCat = new Map<string, number>()
    despesas.forEach((l) => porCat.set(l.categoria_id ?? '', (porCat.get(l.categoria_id ?? '') ?? 0) + l.valor))
    const cats = [...porCat.entries()]
      .map(([id, valor]) => {
        const c = f.categorias.find((x) => x.id === id)
        return { nome: c?.nome ?? 'Sem categoria', cor: c?.cor ?? 'var(--suave)', valor }
      })
      .sort((a, b) => b.valor - a.valor)

    const limite = new Date(); limite.setDate(limite.getDate() + 7)
    const pendentes = f.contas.filter((c) => !c.pago_em && c.tipo === 'despesa')
    const aReceberLista = f.contas.filter((c) => !c.pago_em && c.tipo === 'receita')
    const em7 = pendentes.filter((c) => c.vencimento <= iso(limite))

    // ----- Previsão de saldo -----
    // dia até onde já é "realizado": hoje no mês atual, fim do mês no passado, nenhum no futuro
    const limiteReal = mesFuturo ? 0 : mesAtual ? diaHoje : ultimoDia
    const deltaLanc = Array.from({ length: ultimoDia + 1 }, () => 0)
    f.lancamentos.forEach((l) => { deltaLanc[deIso(l.data).getDate()] += l.tipo === 'receita' ? l.valor : -l.valor })
    const deltaPend = Array.from({ length: ultimoDia + 1 }, () => 0)
    const iniIso = iso(mes)
    ;[...pendentes, ...aReceberLista].forEach((c) => {
      // contas atrasadas (ou de meses anteriores) entram no saldo previsto a partir de hoje
      const dia = c.vencimento < iniIso ? Math.max(1, limiteReal) : Math.max(deIso(c.vencimento).getDate(), limiteReal || 1)
      deltaPend[Math.min(dia, ultimoDia)] += c.tipo === 'receita' ? c.valor : -c.valor
    })
    const pontos: PontoSaldo[] = []
    let acumLanc = f.saldoAnterior, acumPend = 0
    let menor = { valor: Infinity, dia: 1 }
    for (let dia = 1; dia <= ultimoDia; dia++) {
      acumLanc += deltaLanc[dia]; acumPend += deltaPend[dia]
      const real = dia <= limiteReal ? acumLanc : null
      const previsto = dia >= Math.max(limiteReal, 1) ? acumLanc + acumPend : null
      if (previsto !== null && previsto < menor.valor) menor = { valor: previsto, dia }
      pontos.push({ dia, real, previsto })
    }
    const somaAte = (d: number) => deltaLanc.slice(0, d + 1).reduce((a, b) => a + b, 0)
    const aPagar = pendentes.reduce((a, c) => a + c.valor, 0)
    const aReceber = aReceberLista.reduce((a, c) => a + c.valor, 0)
    const previsao: DadosPrevisao = {
      saldoAnterior: f.saldoAnterior,
      saldoAtual: f.saldoAnterior + somaAte(limiteReal),
      receitasLancadas: totRec, despesasLancadas: totDesp,
      aReceber, aPagar, qtdReceber: aReceberLista.length, qtdPagar: pendentes.length,
      previsto: f.saldoAnterior + totRec - totDesp + aReceber - aPagar,
      menor: menor.valor === Infinity ? { valor: 0, dia: 1 } : menor,
      pontos,
      rotuloAtual: mesAtual ? 'Saldo hoje' : mesFuturo ? 'Saldo no início do mês' : 'Saldo no fim do mês',
    }

    const atual = { receitas: totRecAtual, despesas: totDespAtual, qtdReceitas: recAtuais.length, qtdDespesas: despAtuais.length }
    const previsto = {
      receitas: totRec + aReceber, despesas: totDesp + aPagar,
      qtdReceitas: receitas.length + aReceberLista.length, qtdDespesas: despesas.length + pendentes.length,
      aReceber, aPagar,
    }

    return {
      atual, previsto, media, dias, cats, previsao,
      aPagar7: em7.reduce((a, c) => a + c.valor, 0), qtdPend: pendentes.length,
      atrasadas: pendentes.filter((c) => c.vencimento < hoje).length,
    }
  }, [f.lancamentos, f.categorias, f.contas, f.saldoAnterior, mes])

  const mostrar = (a: Aba) => !celular || aba === a

  return (
    <div className={celular ? 'app app-celular' : 'app'}>
      <div className="moldura">
        <Cabecalho mes={mes} setMes={setMes} tema={prefs.tema} alternarTema={prefs.alternarTema}
          layout={prefs.layout} escolherLayout={prefs.escolherLayout} sair={() => supabase.auth.signOut()} />

        <main className="conteudo" aria-busy={f.carregando}>
          {f.erro && (
            <div className="aviso aviso-erro faixa" role="alert">
              <span>Erro: {f.erro}</span>
              <button className="botao-link" onClick={f.limparErro}>Fechar</button>
            </div>
          )}
          {calc.atrasadas > 0 && mostrar('inicio') && (
            <div className="aviso aviso-alerta faixa" role="status">
              Você tem {calc.atrasadas} {calc.atrasadas === 1 ? 'conta atrasada' : 'contas atrasadas'}.
              <button className="botao-link" onClick={() => { setAba('contas'); document.getElementById('planejamento')?.scrollIntoView({ behavior: 'smooth' }) }}>Ver contas</button>
            </div>
          )}

          {mostrar('inicio') && (
            <>
              <Resumo atual={calc.atual} previsto={calc.previsto} rotuloAtual={calc.previsao.rotuloAtual}
                mediaDiaria={calc.media} aPagar7={calc.aPagar7} qtdPendentes={calc.qtdPend} />
              <Previsao d={calc.previsao} compacto={celular} />
              <section id="graficos" className="linha">
                <GraficoDiario dias={calc.dias} media={calc.media} compacto={celular} />
                <PorCategoria itens={calc.cats} gerenciar={(fechar) => (
                  <GerenciarCategorias categorias={f.categorias} atualizar={f.atualizarCategoria}
                    excluir={f.excluirCategoria} criar={f.adicionarCategoria} fechar={fechar} />
                )} />
              </section>
            </>
          )}

          {mostrar('lancar') && (
            <section id="lancar" className="linha">
              <NovoLancamento categorias={f.categorias} adicionar={f.adicionarLancamento} criarCategoria={f.adicionarCategoria} />
              <ListaLancamentos itens={f.lancamentos} categorias={f.categorias} mes={mes} f={f} importar={() => setImportando(true)} />
            </section>
          )}

          {mostrar('contas') && (
            <Planejamento contas={f.contas} categorias={f.categorias} compacto={celular}
              pagar={f.pagarConta} desfazer={f.desfazerPagamento} excluir={f.excluirConta} adicionar={f.adicionarConta} criarCategoria={f.adicionarCategoria}
              programados={f.lancamentos.filter((l) => l.data > hojeIso() || !!l.grupo_parcela).sort((a, b) => a.data.localeCompare(b.data))}
              excluirLancamento={f.excluirLancamento}
              extra={<ProgramarParcelas lancamentos={f.lancamentos} f={f} />} />
          )}
        </main>

        {importando && <ImportarExtrato categorias={f.categorias} contas={f.contas} f={f} fechar={() => setImportando(false)} />}

        {celular && (
          <nav aria-label="Seções" className="abas">
            {([['inicio', 'Início', IconeInicio], ['lancar', 'Lançar', IconeMais], ['contas', 'Contas', IconeCalendario]] as const).map(([id, nome, Icone]) => (
              <button key={id} aria-current={aba === id ? 'page' : undefined} onClick={() => setAba(id)}>
                <Icone width={22} height={22} />
                <span>{nome}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </div>
  )
}
