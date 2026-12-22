import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  Aviso,
  Bloco,
  CabecalhoPagina,
  Carregando,
  Janela,
  Pagina,
  Selo,
  Vazio,
} from '../../components/ui';
import { CampoDeData } from '../../components/CampoDeData';
import { api, mensagemErro, mensagemErroDeArquivo } from '../../lib/api';
import { formatBRL, hojeEmBrasilia } from '../../lib/format';

interface Achado {
  id: number;
  nome: string;
  documento: string;
  bairro: string;
  cidade: string;
  ativo: boolean;
}

interface Contrato {
  /** Só para a ação: na tela o contrato é o endereço. */
  id: number;
  endereco: string;
  plano: string | null;
  situacao: string;
  situacaoNome: string;
  pode: boolean;
  bloqueioManual: boolean;
  confiancaRestrita: boolean;
  confiancaAtiva: boolean;
  ultimaConfianca: string | null;
  liberadoAte: string | null;
}

interface Boleto {
  id: number;
  vencimento: string;
  vencido: boolean;
  diasDeAtraso: number;
  valor: number;
  codigoDeBarras: string | null;
  endereco: string | null;
}

interface Ficha {
  cliente: { id: number; nome: string; documento: string; alerta: string };
  contratos: Contrato[];
  atendimento: { data: string | null; texto: string | null } | null;
  pagamentos: Array<{
    id: number;
    vencimento: string | null;
    pagoEm: string;
    valor: number;
    diasDeAtraso: number;
  }>;
  boletos: Boleto[];
}

type Opcao = 'confianca' | 'temporaria' | 'data';
const OPCOES: Record<Opcao, { nome: string; botao: string }> = {
  confianca: { nome: 'Desbloqueio de confiança', botao: 'Desbloquear' },
  temporaria: { nome: 'Liberar temporariamente', botao: 'Liberar' },
  data: { nome: 'Não bloquear até…', botao: 'Gravar' },
};

/** Dia puro do IXC ("AAAA-MM-DD"), sem passar por fuso. */
const diaBr = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '—');
/** Hoje mais tantos dias, "AAAA-MM-DD". */
const daquiA = (dias: number) =>
  new Date(Date.parse(hojeEmBrasilia()) + dias * 86_400_000).toISOString().slice(0, 10);
const atraso = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'} de atraso`;

async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

/**
 * Desbloquear a internet de um cliente: achar por nome, CPF ou CNPJ, escolher
 * o endereço e liberar no IXC. Ao lado, os últimos pagamentos, para decidir, e
 * o código do boleto, para mandar.
 */
export function Desbloqueio() {
  const [digitado, setDigitado] = useState('');
  const [termo, setTermo] = useState('');
  const [clienteId, setClienteId] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTermo(digitado.trim()), 400);
    return () => clearTimeout(t);
  }, [digitado]);

  const busca = useQuery({
    queryKey: ['desbloqueio', 'busca', termo],
    queryFn: async () =>
      (await api.get<{ total: number; lista: Achado[] }>('/desbloqueio/clientes', { params: { q: termo } }))
        .data,
    enabled: clienteId === null && termo.length >= 3,
    retry: false,
  });

  return (
    <Pagina>
      <CabecalhoPagina secao="Desbloqueio" titulo="Desbloquear cliente" />
      <div className="mx-auto max-w-3xl">
        <form
          role="search"
          className="mb-4"
          onSubmit={(e) => {
            e.preventDefault();
            setTermo(digitado.trim());
          }}
        >
          <label className="rotulo" htmlFor="db-busca">
            Cliente
          </label>
          <input
            id="db-busca"
            type="search"
            autoFocus
            autoComplete="off"
            value={digitado}
            onChange={(e) => {
              setDigitado(e.target.value);
              setClienteId(null);
            }}
            placeholder="Nome, CPF ou CNPJ"
            className="campo"
          />
        </form>

        {clienteId !== null ? (
          <FichaDoCliente key={clienteId} id={clienteId} />
        ) : (
          <>
            {busca.isError && <Aviso tom="erro">{mensagemErro(busca.error)}</Aviso>}
            {busca.isFetching && <Carregando texto="Procurando no IXC…" />}
            {busca.data && !busca.isFetching && termo.length >= 3 && (
              <Bloco semPadding>
                {busca.data.lista.length === 0 ? (
                  <Vazio titulo="Nenhum cliente encontrado">Confira o nome, o CPF ou o CNPJ.</Vazio>
                ) : (
                  <ul className="lista-dividida">
                    {busca.data.lista.map((c) => (
                      <li key={c.id} className="linha">
                        <button
                          type="button"
                          onClick={() => setClienteId(c.id)}
                          className="block w-full px-4 py-3 text-left md:px-5"
                        >
                          <span className="block text-sm font-medium text-tinta-900">{c.nome}</span>
                          <span className="block text-[12px] text-tinta-500">
                            {[c.documento, c.bairro, c.cidade, c.ativo ? '' : 'cadastro inativo']
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {busca.data.total > busca.data.lista.length && (
                  <p className="px-4 py-3 text-[12px] text-tinta-500 md:px-5">
                    Mostrando {busca.data.lista.length} de {busca.data.total}. Digite mais do nome.
                  </p>
                )}
              </Bloco>
            )}
          </>
        )}
      </div>
    </Pagina>
  );
}

function FichaDoCliente({ id }: { id: number }) {
  const qc = useQueryClient();
  const chave = ['desbloqueio', 'cliente', id];
  const ficha = useQuery({
    queryKey: chave,
    queryFn: async () => (await api.get<Ficha>(`/desbloqueio/clientes/${id}`)).data,
    // A situação do contrato muda a toda hora no IXC: nunca a de antes.
    staleTime: 0,
    gcTime: 0,
  });
  const [pedido, setPedido] = useState<{ contrato: Contrato; opcao: Opcao } | null>(null);
  const [enviando, setEnviando] = useState<number | null>(null);
  const [resultados, setResultados] = useState<Record<number, { ok: boolean; texto: string }>>({});
  // O clique duplo chega antes de o React redesenhar o botão desligado.
  const ocupado = useRef(false);

  if (ficha.isLoading) return <Carregando texto="Lendo o cliente no IXC…" />;
  if (!ficha.data) {
    return (
      <Aviso
        tom="erro"
        acao={
          <button type="button" className="btn btn-neutro btn-p" onClick={() => void ficha.refetch()}>
            Tentar de novo
          </button>
        }
      >
        {mensagemErro(ficha.error)}
      </Aviso>
    );
  }
  const { cliente, contratos, atendimento, pagamentos, boletos } = ficha.data;

  async function enviar(contrato: Contrato, opcao: Opcao, ate: string) {
    if (ocupado.current) return;
    ocupado.current = true;
    setPedido(null);
    setEnviando(contrato.id);
    let r: { ok: boolean; texto: string };
    try {
      const rota = `/desbloqueio/clientes/${id}/contratos/${contrato.id}`;
      const ciente = contrato.bloqueioManual;
      const { liberadoAte, liberou } = (
        opcao === 'data'
          ? await api.post<{ liberadoAte: string | null; liberou?: boolean }>(`${rota}/nao-bloquear`, { ate, ciente })
          : await api.post<{ liberadoAte: string | null; liberou?: boolean }>(rota, { opcao, ciente })
      ).data;
      r = {
        ok: true,
        texto:
          (liberou === false ? 'Data gravada, conferido no IXC.' : 'Internet liberada, conferido no IXC.') +
          (liberadoAte ? ` Não bloqueia de novo até ${diaBr(liberadoAte)}.` : ''),
      };
    } catch (e) {
      r = { ok: false, texto: mensagemErro(e) };
    }
    setResultados((atual) => ({ ...atual, [contrato.id]: r }));
    await qc.invalidateQueries({ queryKey: chave });
    setEnviando(null);
    ocupado.current = false;
  }

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-tinta-900">{cliente.nome}</h2>
          <p className="text-sm text-tinta-500">{cliente.documento}</p>
        </div>
        <button
          type="button"
          className="btn btn-neutro btn-p shrink-0"
          disabled={ficha.isFetching || enviando !== null}
          onClick={() => {
            setResultados({});
            void ficha.refetch();
          }}
        >
          {ficha.isFetching ? 'Lendo…' : 'Atualizar'}
        </button>
      </div>
      {ficha.isError && <Aviso tom="erro">{mensagemErro(ficha.error)}</Aviso>}
      {cliente.alerta && <Aviso tom="atencao">{cliente.alerta}</Aviso>}

      <div className="space-y-4">
        <Bloco titulo="Qual endereço desbloquear?" semPadding>
          {contratos.length === 0 && <Vazio titulo="Nenhum contrato ativo no IXC" />}
          <ul className="lista-dividida">
            {contratos.map((c) => {
              const r = resultados[c.id];
              return (
                <li key={c.id} className="space-y-2.5 px-4 py-4 md:px-5">
                  <p className="font-medium text-tinta-900">{c.endereco}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Selo tom={c.situacao === 'A' ? 'pago' : c.bloqueioManual ? 'atencao' : c.pode ? 'erro' : 'neutro'}>
                      {c.situacaoNome}
                    </Selo>
                    {c.plano && <Selo>Plano {c.plano}</Selo>}
                  </div>
                  {c.bloqueioManual && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                      <strong>Bloqueio manual.</strong> Pode ser uma pausa pedida pelo cliente, e não falta de
                      pagamento.{' '}
                      {atendimento &&
                        (atendimento.texto
                          ? `Atendimento de ${diaBr(atendimento.data)}: “${atendimento.texto}”`
                          : 'Não deu para ler os atendimentos: confira no IXC.')}
                    </p>
                  )}
                  {c.pode && c.confiancaRestrita && (
                    <p className="text-[12px] text-tinta-500">
                      O IXC restringe o desbloqueio de confiança neste contrato e pode recusar.
                    </p>
                  )}
                  {c.pode && c.ultimaConfianca && (
                    <p className="text-[12px] text-tinta-500">
                      Último desbloqueio de confiança: {diaBr(c.ultimaConfianca)}.
                    </p>
                  )}
                  {c.liberadoAte && c.liberadoAte >= hojeEmBrasilia() && (
                    <p className="text-[12px] text-tinta-500">
                      Não bloquear até {diaBr(c.liberadoAte)}
                      {c.confiancaAtiva ? ' (desbloqueio de confiança)' : ''}.
                    </p>
                  )}
                  {r && (
                    <p role="status" className={`text-sm font-medium ${r.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                      {r.texto}
                    </p>
                  )}
                  {enviando === c.id && <p className="text-sm text-tinta-600">Aguardando o IXC…</p>}
                  {(c.pode || c.situacao === 'A') && enviando !== c.id && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(c.pode ? (['confianca', 'temporaria', 'data'] as const) : (['data'] as const)).map((o) => (
                        <button
                          key={o}
                          type="button"
                          disabled={enviando !== null || ficha.isFetching}
                          onClick={() => setPedido({ contrato: c, opcao: o })}
                          className={`btn ${o === 'confianca' ? 'btn-primario' : 'btn-neutro'} ${o === 'data' ? 'sm:col-span-2' : ''}`}
                        >
                          {OPCOES[o].nome}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Bloco>

        <Bloco titulo="Últimos 3 pagamentos" semPadding>
          {pagamentos.length === 0 && <Vazio titulo="Nenhum pagamento no IXC" />}
          <ul className="lista-dividida">
            {pagamentos.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 md:px-5">
                <span>
                  <span className="block text-sm font-medium text-tinta-900">Pago em {diaBr(p.pagoEm)}</span>
                  <span className="block text-[12px] text-tinta-500">Vencimento {diaBr(p.vencimento)}</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-sm font-semibold tabular-nums text-tinta-900">{formatBRL(p.valor)}</span>
                  <Selo pequeno tom={p.diasDeAtraso > 0 ? 'erro' : 'pago'}>
                    {p.diasDeAtraso > 0 ? atraso(p.diasDeAtraso) : 'Em dia'}
                  </Selo>
                </span>
              </li>
            ))}
          </ul>
        </Bloco>

        <Bloco
          titulo={boletos[0]?.vencido ? (boletos.length > 1 ? `${boletos.length} boletos vencidos` : 'Boleto vencido') : 'Próximo boleto'}
          semPadding
        >
          {boletos.length === 0 && <Vazio titulo="Nenhum boleto em aberto no IXC" />}
          <ul className="lista-dividida">
            {boletos.map((b) => (
              <BoletoNaTela key={b.id} clienteId={id} boleto={b} mostraEndereco={contratos.length > 1} />
            ))}
          </ul>
        </Bloco>
      </div>

      {pedido && (
        <Confirmacao
          cliente={cliente.nome}
          contrato={pedido.contrato}
          opcao={pedido.opcao}
          onFechar={() => setPedido(null)}
          onConfirmar={(ate) => void enviar(pedido.contrato, pedido.opcao, ate)}
        />
      )}
    </>
  );
}

function Confirmacao({
  cliente,
  contrato,
  opcao,
  onFechar,
  onConfirmar,
}: {
  cliente: string;
  contrato: Contrato;
  opcao: Opcao;
  onFechar: () => void;
  onConfirmar: (ate: string) => void;
}) {
  const [ciente, setCiente] = useState(false);
  const hoje = hojeEmBrasilia();
  const [ate, setAte] = useState(contrato.liberadoAte && contrato.liberadoAte > hoje ? contrato.liberadoAte : daquiA(3));
  const datavel = ate >= hoje && ate <= daquiA(180);
  return (
    <Janela titulo={opcao === 'data' ? 'Não bloquear até' : `${OPCOES[opcao].nome}?`} onFechar={onFechar} guardaSozinha>
      <div className="space-y-4">
        <div>
          <p className="font-semibold text-tinta-900">{cliente}</p>
          <p className="text-sm text-tinta-700">{contrato.endereco}</p>
          {contrato.plano && <p className="text-sm text-tinta-500">Plano {contrato.plano}</p>}
        </div>
        {opcao === 'data' && (
          <div className="max-w-xs">
            <label className="rotulo" htmlFor="db-ate">
              Não bloquear até
            </label>
            <CampoDeData id="db-ate" valor={ate} onChange={setAte} min={hoje} max={daquiA(180)} className="campo" />
          </div>
        )}
        <p className="text-sm text-tinta-600">
          {contrato.pode
            ? opcao === 'data'
              ? 'A internet será liberada agora, mesmo com os outros desbloqueios já usados, e não bloqueia por atraso até essa data.'
              : 'A internet deste endereço será liberada agora no IXC.'
            : 'O IXC não bloqueia este endereço por atraso até essa data.'}
        </p>
        {contrato.bloqueioManual && (
          <label className="flex cursor-pointer items-start gap-3 text-sm text-tinta-800">
            <input
              type="checkbox"
              checked={ciente}
              onChange={(e) => setCiente(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            O bloqueio é manual e pode ser pausa. Conferi, e é para liberar mesmo assim.
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-neutro" onClick={onFechar}>
            Voltar
          </button>
          <button
            type="button"
            className="btn btn-primario"
            disabled={(contrato.bloqueioManual && !ciente) || (opcao === 'data' && !datavel)}
            onClick={() => onConfirmar(ate)}
          >
            {opcao === 'data' && contrato.pode ? 'Liberar e gravar' : OPCOES[opcao].botao}
          </button>
        </div>
      </div>
    </Janela>
  );
}

function BoletoNaTela({
  clienteId,
  boleto,
  mostraEndereco,
}: {
  clienteId: number;
  boleto: Boleto;
  mostraEndereco: boolean;
}) {
  const [pix, setPix] = useState<{ codigo: string; valor: number } | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [buscando, setBuscando] = useState<'pix' | 'pdf' | null>(null);
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);

  async function copiarBarras() {
    const ok = await copiar(boleto.codigoDeBarras ?? '');
    setAviso({ erro: !ok, texto: ok ? 'Código de barras copiado.' : 'Não deu para copiar neste aparelho.' });
  }
  async function copiarPix() {
    let p = pix;
    if (!p) {
      setBuscando('pix');
      setAviso(null);
      try {
        p = (
          await api.post<{ codigo: string; valor: number }>(`/desbloqueio/clientes/${clienteId}/pix`, {
            tituloId: boleto.id,
          })
        ).data;
        setPix(p);
      } catch (e) {
        setAviso({ erro: true, texto: mensagemErro(e) });
        return;
      } finally {
        setBuscando(null);
      }
    }
    // O iPhone só copia no próprio toque: o código fica na tela para o segundo.
    const ok = await copiar(p.codigo);
    setAviso({
      erro: false,
      texto: ok
        ? `Código Pix copiado (${formatBRL(p.valor)}).`
        : 'O código Pix está aqui embaixo. Toque de novo em Copiar código Pix.',
    });
  }

  /** No celular, abre o Compartilhar (WhatsApp); no computador, baixa o arquivo. */
  async function enviarPdf() {
    let f = pdf;
    if (!f) {
      setBuscando('pdf');
      setAviso(null);
      try {
        const res = await api.get<Blob>(`/desbloqueio/clientes/${clienteId}/boletos/${boleto.id}/pdf`, {
          responseType: 'blob',
        });
        f = new File([res.data], `boleto-${diaBr(boleto.vencimento).replace(/\//g, '-')}.pdf`, {
          type: 'application/pdf',
        });
        setPdf(f);
      } catch (e) {
        setAviso({ erro: true, texto: await mensagemErroDeArquivo(e) });
        return;
      } finally {
        setBuscando(null);
      }
    }
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] })) {
      try {
        await navigator.share({ files: [f], title: f.name });
        setAviso(null);
      } catch (e) {
        // Fechar sem escolher ninguém não é erro. O iPhone recusa o
        // Compartilhar depois da espera: o segundo toque já tem o arquivo.
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setAviso({ erro: false, texto: 'PDF pronto. Toque de novo em Enviar PDF do boleto.' });
      }
      return;
    }
    const url = URL.createObjectURL(f);
    const link = document.createElement('a');
    link.href = url;
    link.download = f.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setAviso({ erro: false, texto: 'PDF baixado neste aparelho.' });
  }

  return (
    <li className="space-y-2.5 px-4 py-4 md:px-5">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-sm font-medium text-tinta-900">
            {boleto.vencido ? 'Venceu' : 'Vence'} em {diaBr(boleto.vencimento)}
          </span>
          <span className="block text-[12px] text-tinta-500">
            {boleto.vencido ? atraso(boleto.diasDeAtraso) : 'Próximo a vencer'}
            {mostraEndereco && boleto.endereco ? ` · ${boleto.endereco}` : ''}
          </span>
        </span>
        <span className="text-sm font-semibold tabular-nums text-tinta-900">{formatBRL(boleto.valor)}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className="btn btn-neutro" disabled={!boleto.codigoDeBarras} onClick={() => void copiarBarras()}>
          Copiar código de barras
        </button>
        <button type="button" className="btn btn-neutro" disabled={buscando !== null} onClick={() => void copiarPix()}>
          {buscando === 'pix' ? 'Buscando o Pix…' : 'Copiar código Pix'}
        </button>
        <button type="button" className="btn btn-neutro sm:col-span-2" disabled={buscando !== null} onClick={() => void enviarPdf()}>
          {buscando === 'pdf' ? 'Gerando o PDF…' : 'Enviar PDF do boleto'}
        </button>
      </div>
      {!boleto.codigoDeBarras && (
        <p className="text-[12px] text-tinta-500">Este boleto não tem código de barras no IXC. Use o Pix.</p>
      )}
      {aviso && (
        <p role="status" className={`text-sm ${aviso.erro ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
          {aviso.texto}
        </p>
      )}
      {pix && (
        <textarea readOnly rows={3} aria-label="Código Pix copia e cola" value={pix.codigo} className="campo break-all font-mono text-xs" />
      )}
    </li>
  );
}
