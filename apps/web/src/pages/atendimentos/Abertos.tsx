import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import {
  Aviso,
  Bloco,
  CabecalhoPagina,
  Carregando,
  Indicador,
  Pagina,
  Selo,
  Vazio,
} from '../../components/ui';
import { CampoDeData } from '../../components/CampoDeData';
import { api, mensagemErro } from '../../lib/api';

interface Atendimento {
  id: number;
  protocolo: string;
  abertoEm: string;
  situacao: string;
  situacaoNome: string;
  titulo: string;
  assunto: string;
  setor: string;
  responsavel: string;
  osAbertas: number[];
}

/** Cliente e descrição: só das linhas que aparecem, à parte da lista. */
interface Detalhe {
  id: number;
  cliente: string;
  descricao: string;
}

interface Resultado {
  id: number;
  ok: boolean;
  motivo?: string;
}

const SITUACOES = [
  { id: 'N', nome: 'Novo' },
  { id: 'P', nome: 'Pendente' },
  { id: 'EP', nome: 'Em progresso' },
] as const;

/**
 * As duas abas. O atendimento que ainda tem O.S. aberta não se soluciona: vai
 * para Em progresso. O que é só atendimento se soluciona.
 */
const MODOS = {
  so: {
    titulo: 'Só atendimento',
    os: 'sem',
    situacoes: ['N', 'P', 'EP'],
    inicio: ['N'],
    rota: '/atendimentos/solucionar',
    verbo: 'Solucionar',
    feito: 'solucionado(s)',
  },
  'com-os': {
    titulo: 'Com O.S. aberta',
    os: 'com',
    situacoes: ['N', 'P'],
    inicio: ['N', 'P'],
    rota: '/atendimentos/em-progresso',
    verbo: 'Passar para Em progresso',
    feito: 'passado(s) para Em progresso',
  },
} as const;

/** O que vai ao IXC por pedido — o limite da API. */
const LOTE = 100;
/** Linhas desenhadas de uma vez; o resto aparece em "Mostrar mais". */
const PAGINA = 300;

function dataBr(iso: string): string {
  const [d, h] = iso.split(' ');
  const [a, m, dia] = (d ?? '').split('-');
  return dia ? `${dia}/${m}/${a}${h ? ` ${h.slice(0, 5)}` : ''}` : iso;
}

function sem(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Os atendimentos do IXC esquecidos abertos, para marcar como Solucionado em
 * massa: os marcados, ou todos os abertos até uma data. Vai em lotes, e só
 * conta como feito o que o IXC devolveu Solucionado.
 */
export function AtendimentosAbertos({ modo }: { modo: keyof typeof MODOS }) {
  const m = MODOS[modo];
  const qc = useQueryClient();
  const [situacoes, setSituacoes] = useState<string[]>([...m.inicio]);
  const [ate, setAte] = useState('');
  const [busca, setBusca] = useState('');
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [mostrar, setMostrar] = useState(PAGINA);
  const [andamento, setAndamento] = useState<{ feitos: number; total: number } | null>(null);
  const [falhas, setFalhas] = useState<Resultado[]>([]);
  const [fim, setFim] = useState<string | null>(null);
  const parar = useRef(false);

  const chave = ['atendimentos', modo, situacoes.join(','), ate];
  const lista = useQuery({
    queryKey: chave,
    queryFn: async () =>
      (
        await api.get<Atendimento[]>('/atendimentos', {
          params: { situacoes: situacoes.join(','), os: m.os, ...(ate ? { ate } : {}) },
        })
      ).data,
    enabled: situacoes.length > 0,
  });

  const todos = useMemo(() => lista.data ?? [], [lista.data]);
  const [detalhes, setDetalhes] = useState<Map<number, Detalhe>>(new Map());
  const visiveis = useMemo(() => {
    const t = sem(busca.trim());
    if (!t) return todos;
    return todos.filter((a) => {
      const d = detalhes.get(a.id);
      return sem(
        `${a.protocolo} ${a.id} ${d?.cliente ?? ''} ${a.titulo} ${a.assunto} ${a.setor} ${a.responsavel} ${d?.descricao ?? ''}`,
      ).includes(t);
    });
  }, [todos, busca, detalhes]);

  // As linhas na tela, em pedaços de 300: cada pedaço pede cliente e descrição.
  const naTela = visiveis.slice(0, mostrar);
  const pedacos: number[][] = [];
  for (let i = 0; i < naTela.length; i += PAGINA) pedacos.push(naTela.slice(i, i + PAGINA).map((a) => a.id));
  useQueries({
    queries: pedacos.map((ids) => ({
      queryKey: ['atendimentos', 'detalhes', ids.join(',')],
      queryFn: async () => {
        const r = (await api.get<Detalhe[]>('/atendimentos/detalhes', { params: { ids: ids.join(',') } })).data;
        setDetalhes((atual) => {
          const novo = new Map(atual);
          for (const d of r) novo.set(d.id, d);
          return novo;
        });
        return r;
      },
      staleTime: 10 * 60_000,
    })),
  });

  const rodando = andamento !== null;

  function alternar(ids: number[], ligar: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      for (const id of ids) {
        if (ligar) novo.add(id);
        else novo.delete(id);
      }
      return novo;
    });
  }

  async function solucionar(ids: number[]) {
    parar.current = false;
    setFalhas([]);
    setFim(null);
    setAndamento({ feitos: 0, total: ids.length });
    let ok = 0;
    const erradas: Resultado[] = [];
    try {
      for (let i = 0; i < ids.length; i += LOTE) {
        if (parar.current) break;
        const r = (
          await api.post<Resultado[]>(m.rota, { ids: ids.slice(i, i + LOTE) })
        ).data;
        ok += r.filter((x) => x.ok).length;
        erradas.push(...r.filter((x) => !x.ok));
        setFalhas([...erradas]);
        setAndamento({ feitos: Math.min(i + LOTE, ids.length), total: ids.length });
        const feitos = new Set(r.filter((x) => x.ok).map((x) => x.id));
        setMarcados((atual) => new Set([...atual].filter((id) => !feitos.has(id))));
      }
      setFim(
        `${ok} atendimento(s) ${m.feito}` +
          (erradas.length ? `, ${erradas.length} não` : '') +
          (parar.current ? ' — parado antes do fim' : '') +
          '.',
      );
    } catch (e) {
      setFim(`${ok} ${m.feito} antes de parar. ${mensagemErro(e)}`);
    } finally {
      setAndamento(null);
      void qc.invalidateQueries({ queryKey: ['atendimentos'] });
    }
  }

  function solucionarMarcados() {
    const ids = todos.filter((a) => marcados.has(a.id)).map((a) => a.id);
    if (ids.length === 0) return;
    if (confirm(`${m.verbo}: ${ids.length} atendimento(s) no IXC?`)) void solucionar(ids);
  }

  function solucionarTodos() {
    if (todos.length === 0) return;
    const nomes = SITUACOES.filter((s) => situacoes.includes(s.id)).map((s) => s.nome).join(', ');
    const limite = ate ? ` abertos até ${dataBr(ate)}` : '';
    if (
      confirm(
        `${m.verbo}: TODOS os ${todos.length} atendimento(s) ${nomes}${limite} no IXC?`,
      )
    ) {
      void solucionar(todos.map((a) => a.id));
    }
  }

  const todosVisiveisMarcados = visiveis.length > 0 && visiveis.every((a) => marcados.has(a.id));
  const maisAntigo = todos[0]?.abertoEm;

  return (
    <Pagina>
      <CabecalhoPagina secao="Atendimentos" titulo={m.titulo} />

      {lista.isError && <Aviso tom="erro">{mensagemErro(lista.error)}</Aviso>}
      {fim && <Aviso tom={falhas.length ? 'atencao' : 'pago'}>{fim}</Aviso>}
      {falhas.length > 0 && (
        <Aviso tom="atencao">
          {falhas.slice(0, 20).map((f) => (
            <span key={f.id} className="block">
              Atendimento {f.id}: {f.motivo}
            </span>
          ))}
          {falhas.length > 20 && <span className="block">e mais {falhas.length - 20}.</span>}
        </Aviso>
      )}

      <div className="surgir surgir-1 mb-4 grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3">
        <Indicador acento rotulo="Abertos" valor={lista.data ? todos.length : '—'} />
        <Indicador rotulo="Mais antigo" valor={maisAntigo ? dataBr(maisAntigo).slice(0, 10) : '—'} />
        <Indicador rotulo="Marcados" valor={marcados.size} />
      </div>

      <div className="card mb-4 flex flex-col gap-3 p-4">
        <div className="flex flex-wrap gap-2">
          {SITUACOES.filter((s) => (m.situacoes as readonly string[]).includes(s.id)).map((s) => {
            const ligada = situacoes.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                disabled={rodando}
                onClick={() => {
                  setMarcados(new Set());
                  setSituacoes((atual) =>
                    ligada ? atual.filter((x) => x !== s.id) : [...atual, s.id],
                  );
                }}
                className={`btn btn-p ${ligada ? 'btn-primario' : 'btn-neutro'}`}
              >
                {s.nome}
              </button>
            );
          })}
        </div>
        <div className="max-w-xs">
          <label className="rotulo" htmlFor="at-ate">
            Abertos até
          </label>
          <CampoDeData
            id="at-ate"
            valor={ate}
            disabled={rodando}
            onChange={(iso) => {
              setMarcados(new Set());
              setAte(iso);
            }}
            className="campo"
          />
        </div>
        <div className="max-w-md">
          <label className="rotulo" htmlFor="at-busca">
            Buscar
          </label>
          <input
            id="at-busca"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Protocolo, cliente, assunto, responsável…"
            className="campo"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={rodando || todos.length === 0}
            onClick={solucionarTodos}
            className="btn btn-primario"
          >
            {ate
              ? `${m.verbo} todos até ${dataBr(ate)} (${todos.length})`
              : `${m.verbo} todos (${todos.length})`}
          </button>
          {andamento && (
            <>
              <span className="text-sm text-tinta-700">
                Gravando no IXC… {andamento.feitos} de {andamento.total}
              </span>
              <button
                type="button"
                onClick={() => {
                  parar.current = true;
                }}
                className="btn btn-neutro btn-p"
              >
                Parar
              </button>
            </>
          )}
        </div>
      </div>

      {/* Marcar não mexe na lista: a barra flutua (ver `.barra-selecao`). */}
      <div className="barra-selecao-lugar">
        {marcados.size > 0 && (
          <div className="surgir barra-selecao">
            <span className="barra-selecao-titulo whitespace-nowrap">{marcados.size} marcado(s)</span>
            <button
              type="button"
              disabled={rodando}
              onClick={solucionarMarcados}
              className="btn btn-primario btn-p"
            >
              {m.verbo} marcados
            </button>
            <button
              type="button"
              disabled={rodando}
              onClick={() => setMarcados(new Set())}
              className="btn btn-neutro btn-p"
            >
              Desmarcar
            </button>
          </div>
        )}
      </div>

      {lista.isLoading && <Carregando texto="Lendo os atendimentos do IXC…" />}

      {lista.isSuccess && todos.length === 0 && (
        <Bloco>
          <Vazio titulo="Nenhum atendimento aberto">Nada nessas situações.</Vazio>
        </Bloco>
      )}

      {visiveis.length > 0 && (
        <Bloco
          semPadding
          titulo={`${visiveis.length} atendimento(s)`}
          acao={
            <button
              type="button"
              disabled={rodando}
              onClick={() => alternar(visiveis.map((a) => a.id), !todosVisiveisMarcados)}
              className="btn btn-sutil btn-p"
            >
              {todosVisiveisMarcados ? 'Desmarcar todos' : 'Marcar todos'}
            </button>
          }
        >
          <ul className="lista-dividida">
            {naTela.map((a) => {
              const d = detalhes.get(a.id);
              return (
              <li key={a.id} className="linha">
                <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 md:px-5">
                  <input
                    type="checkbox"
                    checked={marcados.has(a.id)}
                    disabled={rodando}
                    onChange={(e) => alternar([a.id], e.target.checked)}
                    className="mt-1 h-4 w-4"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-tinta-900">
                        {d?.cliente || a.titulo || `Atendimento ${a.id}`}
                      </span>
                      {situacoes.length > 1 && (
                        <Selo tom={a.situacao === 'N' ? 'info' : 'neutro'} pequeno>
                          {a.situacaoNome}
                        </Selo>
                      )}
                    </span>
                    <span className="block break-words text-[12px] text-tinta-500">
                      {dataBr(a.abertoEm)}
                      {a.protocolo ? ` · ${a.protocolo}` : ` · #${a.id}`}
                      {a.assunto ? ` · ${a.assunto}` : ''}
                      {a.setor ? ` · ${a.setor}` : ''}
                      {a.responsavel ? ` · ${a.responsavel}` : ''}
                      {a.osAbertas.length > 0 ? ` · O.S. ${a.osAbertas.join(', ')}` : ''}
                    </span>
                    {d?.descricao && (
                      <span className="block truncate text-[12px] text-tinta-500">{d.descricao}</span>
                    )}
                  </span>
                </label>
              </li>
              );
            })}
          </ul>
          {visiveis.length > mostrar && (
            <div className="p-3 text-center">
              <button type="button" onClick={() => setMostrar((m) => m + PAGINA)} className="btn btn-neutro btn-p">
                Mostrar mais ({visiveis.length - mostrar})
              </button>
            </div>
          )}
        </Bloco>
      )}

      <div className="barra-selecao-folga" aria-hidden />
    </Pagina>
  );
}
