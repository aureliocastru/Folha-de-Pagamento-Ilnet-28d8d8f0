import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, mensagemErro } from '../lib/api';
import { abrirArquivo } from '../lib/arquivo';
import { formatBRL } from '../lib/format';
import { Aviso, Janela } from './ui';

/** O recibo da indicação como a janela de quem paga o recebe. */
interface ReciboDaIndicacaoNaTela {
  token: string;
  expiraEm: string;
  assinadoEm: string | null;
  nomeAssinante: string | null;
  nomeRecebedor: string;
  assinaturaPng: string | null;
  modo: 'DESENHADA' | 'DIGITADA';
  vendas: number;
  valor: string;
}

/**
 * O link para quem indicou assinar que recebeu, e quantas vendas a indicação
 * trouxe. Abre já com o link pronto; assinado, vira o comprovante com o PDF.
 */
export function ReciboDaIndicacao({
  idFnApagar,
  onFechar,
}: {
  idFnApagar: number;
  onFechar: () => void;
}) {
  const queryClient = useQueryClient();
  const chave = ['recibo-indicacao', idFnApagar];
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmandoTroca, setConfirmandoTroca] = useState(false);

  const recibo = useQuery({
    queryKey: chave,
    queryFn: async () =>
      (
        await api.get<ReciboDaIndicacaoNaTela | null>(
          `/indicacoes/${idFnApagar}/recibo`,
        )
      ).data,
    // Pergunta até chegar a assinatura, mesmo com a aba no fundo: é enquanto
    // se está no WhatsApp mandando o link que ela chega.
    refetchInterval: (q) => (q.state.data?.assinadoEm ? false : 4000),
    refetchIntervalInBackground: true,
  });

  const gerar = useMutation({
    mutationFn: async (substituir?: boolean) =>
      (
        await api.post<ReciboDaIndicacaoNaTela>(`/indicacoes/${idFnApagar}/recibo`, {
          substituir: substituir || undefined,
        })
      ).data,
    onSuccess: (novo) => {
      queryClient.setQueryData(chave, novo);
      setErro(null);
    },
    onError: (e) => setErro(mensagemErro(e)),
  });

  const vendas = useMutation({
    mutationFn: async (n: number) =>
      (
        await api.put<ReciboDaIndicacaoNaTela>(`/indicacoes/${idFnApagar}/vendas`, {
          vendas: n,
        })
      ).data,
    onSuccess: (novo) => {
      queryClient.setQueryData(chave, novo);
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setErro(null);
    },
    onError: (e) => setErro(mensagemErro(e)),
  });

  const abrirPdf = useMutation({
    mutationFn: () =>
      abrirArquivo(
        `/indicacoes/${idFnApagar}/recibo.pdf`,
        `recibo-indicacao-${idFnApagar}.pdf`,
      ),
    onSuccess: () => setErro(null),
    onError: (e) => setErro(mensagemErro(e)),
  });

  const atual = recibo.data;
  const assinado = Boolean(atual?.assinadoEm);
  const vencido = Boolean(atual && !assinado && new Date(atual.expiraEm) < new Date());
  const linkValido = Boolean(atual) && !assinado && !vencido;

  // Sem recibo ainda (conta etiquetada antes desta função), cria na abertura.
  const jaPediu = useRef(false);
  useEffect(() => {
    if (recibo.isSuccess && !atual && !jaPediu.current) {
      jaPediu.current = true;
      gerar.mutate(false);
    }
  }, [recibo.isSuccess, atual, gerar]);

  const url = atual ? `${window.location.origin}/assinar-indicacao/${atual.token}` : '';
  const mensagem = atual
    ? `Olá! Segue o recibo da sua indicação (${formatBRL(atual.valor)}). ` +
      `Confira e assine por este link: ${url}`
    : '';

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setErro('Não deu para copiar sozinho — selecione o endereço e copie.');
    }
  }

  return (
    <Janela titulo="Recibo da indicação" onFechar={onFechar}>
      <div className="p-5 sm:p-6">
        {recibo.isLoading || (gerar.isPending && !atual) ? (
          <p className="text-sm text-tinta-400">Preparando o recibo…</p>
        ) : atual ? (
          <>
            <div className="rounded-2xl bg-realce p-4">
              <div className="text-sm text-tinta-500">
                Indicação paga a{' '}
                <span className="font-semibold text-tinta-800">{atual.nomeRecebedor}</span>
              </div>
              <div className="valor mt-0.5 text-2xl">{formatBRL(atual.valor)}</div>
            </div>

            <div className="mt-4">
              <label className="rotulo" htmlFor="vendas-indicacao">
                Vendas desta indicação
              </label>
              <select
                id="vendas-indicacao"
                className="campo"
                value={atual.vendas}
                disabled={vendas.isPending}
                onChange={(e) => vendas.mutate(Number(e.target.value))}
              >
                {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'venda' : 'vendas'}
                  </option>
                ))}
              </select>
            </div>

            {assinado ? (
              <div className="mt-5">
                <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
                  <span className="text-base">✓</span>
                  Assinado por {atual.nomeAssinante ?? atual.nomeRecebedor} em{' '}
                  {formatDataHora(atual.assinadoEm!)}.
                </div>
                {atual.assinaturaPng && (
                  <div className="mt-4 rounded-2xl border border-tinta-100 bg-white p-4">
                    <img
                      src={atual.assinaturaPng}
                      alt="Assinatura de quem recebeu"
                      className="mx-auto max-h-24"
                    />
                  </div>
                )}
                <button
                  onClick={() => abrirPdf.mutate()}
                  disabled={abrirPdf.isPending}
                  className="btn btn-primario mt-5 w-full"
                >
                  {abrirPdf.isPending ? 'Abrindo…' : 'Ver o recibo em PDF'}
                </button>
                {confirmandoTroca ? (
                  <div className="mt-4">
                    <Aviso tom="atencao">
                      <p>
                        Coletar de novo <strong>apaga a assinatura atual</strong> e gera
                        um link novo.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmandoTroca(false);
                            gerar.mutate(true);
                          }}
                          disabled={gerar.isPending}
                          className="btn btn-p btn-primario"
                        >
                          Sim, substituir
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmandoTroca(false)}
                          className="btn btn-p btn-neutro"
                        >
                          Cancelar
                        </button>
                      </div>
                    </Aviso>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmandoTroca(true)}
                    className="btn btn-neutro mt-3 w-full"
                  >
                    Coletar assinatura de novo
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-5">
                <div className="rotulo">Link de assinatura</div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    readOnly
                    value={url}
                    onFocus={(e) => e.target.select()}
                    className="campo num flex-1 text-xs"
                  />
                  <button onClick={copiar} disabled={!linkValido} className="btn btn-neutro shrink-0">
                    {copiado ? 'Copiado!' : 'Copiar link'}
                  </button>
                </div>
                {linkValido && (
                  <p className="ajuda">Vale até {formatDataHora(atual.expiraEm)}.</p>
                )}
                {vencido && (
                  <p className="mt-2 text-sm text-amber-700">
                    Este link venceu. Gere outro para mandar de novo.
                  </p>
                )}
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`btn btn-ok flex-1 ${linkValido ? '' : 'pointer-events-none opacity-50'}`}
                  >
                    Mandar no WhatsApp
                  </a>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className={`btn btn-primario flex-1 ${linkValido ? '' : 'pointer-events-none opacity-50'}`}
                  >
                    Assinar agora
                  </a>
                </div>
                <button
                  onClick={() => gerar.mutate(false)}
                  disabled={gerar.isPending}
                  className="btn btn-neutro mt-2 w-full"
                >
                  {vencido ? 'Gerar novo link' : 'Trocar o link'}
                </button>
              </div>
            )}
          </>
        ) : null}

        {erro && (
          <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{erro}</p>
        )}
      </div>
    </Janela>
  );
}

function formatDataHora(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(iso),
  );
}
