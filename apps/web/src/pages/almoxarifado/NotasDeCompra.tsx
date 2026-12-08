import { ajustarAbaixo } from '../../lib/parcelas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CampoDeData } from '../../components/CampoDeData';
import { FormularioEmPassos } from '../../components/FormularioEmPassos';
import {
  Aviso,
  CabecalhoPagina,
  CampoDinheiro,
  Carregando,
  Janela,
  Pagina,
  Selo,
  Vazio,
  type Tom,
} from '../../components/ui';
import { api, mensagemErro } from '../../lib/api';
import { useCelular } from '../../lib/celular';
import { formatBRL, formatData, formatPrecoUnitario } from '../../lib/format';
import {
  dividirEmParcelas,
  hojeIso,
  lerQuantidade,
  notaEmBranco,
  numerosDasPecas,
  pagamentoDaNota,
  pecasSemNumero,
  podeEditar,
  temOQueGuardar,
  totalDaLinha,
  totalDasLinhas,
  type ConteudoDaNota,
  type IntervaloDasParcelas,
  type NotaDeCompra,
  type PagamentoDaNota,
  type RascunhoDeNota,
} from '../../lib/notas-de-compra';
import type { OpcoesDoEstoque } from '../../lib/types';
import { CHAVE_DOS_RASCUNHOS, novoId, useRascunhoDaNota } from './useRascunhoDaNota';

/**
 * As notas fiscais de compra: o almoxarife lança a nota quando o material
 * chega. Os produtos entram no estoque do IXC na hora (uma compra de Entradas
 * › Compras); as parcelas ficam esperando a confirmação do Contas a Pagar — e
 * até lá as datas e os valores delas podem ser editados. A nota fechada sem
 * lançar fica na lista como rascunho.
 */
export function NotasDeCompra() {
  const [lancando, setLancando] = useState<{
    id: string;
    conteudo: ConteudoDaNota;
    guardado: boolean;
  } | null>(null);
  const [editando, setEditando] = useState<NotaDeCompra | null>(null);
  const [aberta, setAberta] = useState<NotaDeCompra | null>(null);
  const [aviso, setAviso] = useState<{ tom: Tom; texto: string } | null>(null);

  const notas = useQuery({
    queryKey: ['almoxarifado', 'notas'],
    queryFn: async () => (await api.get<NotaDeCompra[]>('/almoxarifado/notas')).data,
  });
  const rascunhos = useQuery({
    queryKey: CHAVE_DOS_RASCUNHOS,
    queryFn: async () =>
      (await api.get<RascunhoDeNota[]>('/almoxarifado/notas/rascunhos')).data,
  });
  const vazia = (notas.data ?? []).length === 0 && (rascunhos.data ?? []).length === 0;

  return (
    <Pagina>
      <CabecalhoPagina
        secao="Almoxarifado"
        titulo="Notas fiscais"
        acoes={
          <button
            onClick={() =>
              setLancando({ id: novoId(), conteudo: notaEmBranco(), guardado: false })
            }
            className="btn btn-primario"
          >
            Lançar nota
          </button>
        }
      />

      {aviso && (
        <Aviso
          tom={aviso.tom}
          acao={
            <button onClick={() => setAviso(null)} className="btn btn-sutil btn-p">
              Fechar
            </button>
          }
        >
          {aviso.texto}
        </Aviso>
      )}

      {notas.isError && <Aviso tom="erro">{mensagemErro(notas.error)}</Aviso>}
      {rascunhos.isError && <Aviso tom="erro">{mensagemErro(rascunhos.error)}</Aviso>}

      {notas.isLoading ? (
        <Carregando />
      ) : vazia ? (
        <Vazio titulo="Nenhuma nota lançada">Lance a primeira nota.</Vazio>
      ) : (
        <div className="lista-cartoes">
          {(rascunhos.data ?? []).map((r) => {
            const conteudo = { ...notaEmBranco(), ...r.dados };
            const produtos = conteudo.itens.length;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setLancando({ id: r.id, conteudo, guardado: true })}
                className="cartao-item block w-full text-left"
              >
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <div className="font-semibold text-tinta-900">
                      {conteudo.fornecedor?.nome ?? 'Sem fornecedor'}
                    </div>
                    <div className="num text-xs text-tinta-500">
                      NF {conteudo.numeroNota || 'sem número'} · {produtos} produto
                      {produtos === 1 ? '' : 's'} · salvo por {r.atualizadoPor}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="valor">{formatBRL(totalDasLinhas(conteudo.itens))}</div>
                    <Selo pequeno tom="info">
                      rascunho — não lançada
                    </Selo>
                  </div>
                </div>
              </button>
            );
          })}
          {(notas.data ?? []).map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setAberta(n)}
              className="cartao-item block w-full text-left"
            >
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <div className="font-semibold text-tinta-900">{n.fornecedor.nome}</div>
                  <div className="num text-xs text-tinta-500">
                    NF {n.numeroNota} · {formatData(n.dataEmissao)} · {n.itens.length} produto
                    {n.itens.length === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="valor">{formatBRL(n.valorTotal)}</div>
                  <SeloDaSituacao nota={n} />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {lancando && (
        <LancarNota
          key={lancando.id}
          inicial={lancando.conteudo}
          rascunho={{ id: lancando.id, guardado: lancando.guardado }}
          onFechar={() => setLancando(null)}
          onLancada={(nota) => {
            setLancando(null);
            setAviso({
              tom: nota.itens.every((i) => i.entrou) ? 'pago' : 'atencao',
              texto: resumoDoLancamento(nota),
            });
          }}
        />
      )}

      {editando && (
        <EditarParcelas
          nota={editando}
          onFechar={() => setEditando(null)}
          onSalvas={() => {
            setEditando(null);
            setAviso({ tom: 'pago', texto: `Parcelas da nota ${editando.numeroNota} atualizadas.` });
          }}
        />
      )}

      {aberta && (
        <Janela titulo={`NF ${aberta.numeroNota}`} onFechar={() => setAberta(null)} media>
          <DetalheDaNota nota={aberta} />
          <DesfazerNota
            nota={aberta}
            onFechar={() => setAberta(null)}
            onEditar={() => {
              setAberta(null);
              setAviso(null);
              setEditando(aberta);
            }}
            onDesfeita={() => {
              setAberta(null);
              setAviso({
                tom: 'pago',
                texto: `Nota ${aberta.numeroNota} desfeita: saiu do estoque e do IXC.`,
              });
            }}
          />
        </Janela>
      )}
    </Pagina>
  );
}

function resumoDoLancamento(n: NotaDeCompra): string {
  const entraram = n.itens.filter((i) => i.entrou).length;
  const partes = [
    `Nota ${n.numeroNota} lançada: ${entraram} de ${n.itens.length} produto(s) no estoque (compra #${n.entradaId} no IXC).`,
  ];
  const recusados = n.itens.filter((i) => !i.entrou);
  if (recusados.length > 0) {
    partes.push(
      `O IXC recusou: ${recusados.map((i) => `${i.descricao} (${i.motivo})`).join('; ')}.`,
    );
  }
  const numeradas = n.itens.filter((i) => numerosDasPecas(i));
  if (numeradas.length > 0) {
    partes.push(
      `Marque nos equipamentos: ${numeradas.map((i) => `${i.descricao} — ${numerosDasPecas(i)}`).join('; ')}.`,
    );
  }
  const faltam = n.itens.reduce((s, i) => s + pecasSemNumero(i), 0);
  if (faltam > 0) partes.push(`${faltam} peça(s) ficaram sem número — veja na aba Patrimônios.`);
  if (n.compraAberta) partes.push(`A compra ficou aberta no IXC — ${n.compraAberta}.`);
  if (n.situacao === 'AGUARDANDO') {
    partes.push(
      `${n.parcelas.length} parcela(s) esperando a confirmação do Contas a Pagar.`,
    );
  }
  return partes.join(' ');
}

export function SeloDaSituacao({ nota }: { nota: NotaDeCompra }) {
  if (nota.situacao === 'AGUARDANDO') {
    return (
      <Selo pequeno tom="atencao">
        aguardando o financeiro
      </Selo>
    );
  }
  if (nota.situacao === 'CONFIRMADA') {
    return (
      <Selo pequeno tom="pago">
        contas criadas
      </Selo>
    );
  }
  if (nota.situacao === 'RECUSADA') {
    return (
      <Selo pequeno tom="neutro" titulo={nota.motivoDaRecusa ?? undefined}>
        sem conta (recusada)
      </Selo>
    );
  }
  return (
    <Selo pequeno tom="neutro">
      sem conta a pagar
    </Selo>
  );
}

/** Os produtos e as parcelas de uma nota — o mesmo nas duas telas. */
export function DetalheDaNota({ nota }: { nota: NotaDeCompra }) {
  return (
    <div className="space-y-4 text-sm">
      <div>
        <div className="font-semibold text-tinta-900">{nota.fornecedor.nome}</div>
        <div className="num text-xs text-tinta-500">
          NF {nota.numeroNota} · emitida em {formatData(nota.dataEmissao)} · lançada por{' '}
          {nota.lancadaPor} · compra #{nota.entradaId} no IXC · {nota.almoxarifado}
        </div>
      </div>

      <div className="overflow-x-auto rolagem-fina">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="th">Produto</th>
              <th className="th text-right">Quantidade</th>
              <th className="th text-right">Unitário</th>
              <th className="th text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {nota.itens.map((i) => (
              <tr key={i.produtoId} className="linha">
                <td className="td">
                  {i.descricao}
                  {!i.entrou && (
                    <div className="text-xs text-rose-600">não entrou no IXC: {i.motivo}</div>
                  )}
                  {numerosDasPecas(i) && (
                    <div className="num text-xs font-semibold text-sky-500">
                      Patrimônio {numerosDasPecas(i)}
                    </div>
                  )}
                  {pecasSemNumero(i) > 0 && (
                    <div className="text-xs text-amber-600">
                      {pecasSemNumero(i)} peça(s) sem número de patrimônio
                    </div>
                  )}
                </td>
                <td className="td num text-right">
                  {i.quantidade} {i.unidade}
                </td>
                <td className="td num text-right">{formatPrecoUnitario(i.valorUnitario)}</td>
                <td className="td num text-right">
                  {formatBRL(Math.round(i.quantidade * i.valorUnitario * 100) / 100)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-between border-t border-tinta-200 pt-3">
        <span className="text-tinta-600">Total da nota</span>
        <strong className="valor">{formatBRL(nota.valorTotal)}</strong>
      </div>

      {nota.parcelas.length > 0 && (
        <div>
          <div className="rotulo">Parcelas</div>
          <ul className="space-y-0.5">
            {nota.parcelas.map((p, n) => (
              <li key={n} className="num flex justify-between gap-3 text-tinta-700">
                <span>
                  {n + 1}/{nota.parcelas.length} · vence em {formatData(p.vencimento)}
                  {p.idFnApagar ? ` · título ${p.idFnApagar}` : ''}
                </span>
                <span>{formatBRL(p.valor)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Desfazer a nota: apaga do IXC as contas a pagar que ela gerou, os produtos
 * e a compra. Pede um segundo toque, dizendo o que vai sair.
 */
function DesfazerNota({
  nota,
  onFechar,
  onEditar,
  onDesfeita,
}: {
  nota: NotaDeCompra;
  onFechar: () => void;
  onEditar: () => void;
  onDesfeita: () => void;
}) {
  const qc = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);
  const contas = nota.parcelas.filter((p) => p.idFnApagar).length;

  const desfazer = useMutation({
    mutationFn: async () => api.post(`/almoxarifado/notas/${nota.id}/desfazer`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['almoxarifado'] });
      void qc.invalidateQueries({ queryKey: ['notas-de-compra'] });
      void qc.invalidateQueries({ queryKey: ['contas-abertas'] });
      onDesfeita();
    },
    // O que o IXC recusou pode ter deixado a nota pela metade: a lista relê.
    onError: () => void qc.invalidateQueries({ queryKey: ['almoxarifado', 'notas'] }),
  });

  return (
    <div className="mt-5 border-t border-tinta-200 pt-4">
      {confirmando && (
        <p className="mb-3 text-sm text-tinta-700">
          Sai do estoque: {nota.itens.filter((i) => i.entrou).length} produto(s), com a compra #
          {nota.entradaId} do IXC.
          {contas > 0 && ` Sai do Contas a Pagar: ${contas} conta(s).`}
        </p>
      )}
      {desfazer.isError && (
        <p className="mb-3 text-sm text-rose-600">{mensagemErro(desfazer.error)}</p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {confirmando ? (
          <>
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              disabled={desfazer.isPending}
              className="btn btn-neutro"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => desfazer.mutate()}
              disabled={desfazer.isPending}
              className="btn btn-alerta"
            >
              {desfazer.isPending ? 'Desfazendo no IXC…' : 'Desfazer mesmo'}
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setConfirmando(true)} className="btn btn-alerta mr-auto">
              Desfazer nota
            </button>
            <button type="button" onClick={onFechar} className="btn btn-neutro">
              Fechar
            </button>
            {podeEditar(nota) && (
              <button type="button" onClick={onEditar} className="btn btn-primario">
                Editar parcelas
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lançar
// ---------------------------------------------------------------------------

interface FornecedorIxc {
  idFornecedor: number;
  nome: string;
}

interface LinhaDeProduto {
  chave: string;
  produto: { id: number; descricao: string; unidade: string | null } | null;
  quantidade: string;
  /** Como o `CampoDinheiro` o dá: "12.50" ou "". */
  valorUnitario: string;
}

const ALMOX_LEMBRADO = 'almoxarifado.nota.almox';

function novaLinha(): LinhaDeProduto {
  return {
    chave: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    produto: null,
    quantidade: '',
    valorUnitario: '',
  };
}

/**
 * O formulário de lançar a nota. O que se digita fica guardado no rascunho.
 */
function LancarNota({
  inicial,
  rascunho,
  onFechar,
  onLancada,
}: {
  inicial: ConteudoDaNota;
  /** Onde o rascunho mora, e se ele já existe no servidor. */
  rascunho: { id: string; guardado: boolean };
  onFechar: () => void;
  onLancada: (nota: NotaDeCompra) => void;
}) {
  const qc = useQueryClient();
  const [fornecedor, setFornecedor] = useState(inicial.fornecedor);
  const [numeroNota, setNumeroNota] = useState(inicial.numeroNota);
  const [dataEmissao, setDataEmissao] = useState(inicial.dataEmissao);
  const [almoxId, setAlmoxId] = useState(inicial.almoxId);
  const [linhas, setLinhas] = useState<LinhaDeProduto[]>(() =>
    inicial.itens.length > 0
      ? inicial.itens.map((i) => ({ ...novaLinha(), ...i }))
      : [novaLinha()],
  );
  /** A linha sendo preenchida; as outras ficam só na lista dos itens. */
  const [aberta, setAberta] = useState(() => linhas[linhas.length - 1].chave);
  const celular = useCelular();

  const opcoes = useQuery({
    queryKey: ['almoxarifado', 'produtos', 'opcoes'],
    queryFn: async () =>
      (await api.get<OpcoesDoEstoque>('/almoxarifado/produtos/opcoes')).data,
    staleTime: 5 * 60 * 1000,
  });
  const almoxarifados = useMemo(
    () => (opcoes.data?.almoxarifados ?? []).filter((a) => a.ativo),
    [opcoes.data],
  );

  // O almoxarifado já vem escolhido: o da última nota, ou o da casa.
  useEffect(() => {
    if (almoxId || almoxarifados.length === 0) return;
    let lembrado: string | null = null;
    try {
      lembrado = localStorage.getItem(ALMOX_LEMBRADO);
    } catch {
      // Sem armazenamento, vale o padrão.
    }
    const padrao =
      almoxarifados.find((a) => String(a.id) === lembrado) ??
      almoxarifados.find((a) => a.nome.trim().toUpperCase() === 'ILNET') ??
      almoxarifados[0];
    setAlmoxId(String(padrao.id));
  }, [almoxId, almoxarifados]);

  const total = useMemo(() => totalDasLinhas(linhas), [linhas]);
  const pagamento = usePagamento(total, inicial);

  const linhasProntas = linhas.filter((l) => l.produto);
  const falta = !fornecedor
    ? 'Escolha o fornecedor.'
    : !numeroNota.trim()
      ? 'Falta o número da nota.'
      : linhasProntas.length === 0
        ? 'Escolha pelo menos um produto.'
        : linhasProntas.some((l) => !(lerQuantidade(l.quantidade) > 0))
          ? 'Cada produto precisa da quantidade.'
          : linhasProntas.some((l) => l.valorUnitario === '')
            ? 'Cada produto precisa do valor.'
            : pagamento.falta;

  const conteudo: ConteudoDaNota = {
    fornecedor,
    numeroNota,
    dataEmissao,
    almoxId,
    itens: linhas.flatMap((l) =>
      l.produto
        ? [{ produto: l.produto, quantidade: l.quantidade, valorUnitario: l.valorUnitario }]
        : [],
    ),
    quantas: pagamento.quantas,
    primeiroVencimento: pagamento.primeiroVencimento,
    intervalo: pagamento.intervalo,
    parcelas: pagamento.parcelas,
  };
  const guarda = useRascunhoDaNota(rascunho, conteudo);

  const lancar = useMutation({
    mutationFn: async () => {
      // O rascunho para de se regravar enquanto a nota vai para o IXC.
      await guarda.pausar();
      return (
        await api.post<NotaDeCompra>('/almoxarifado/notas', {
          fornecedorId: fornecedor!.id,
          fornecedorNome: fornecedor!.nome,
          numeroNota: numeroNota.trim(),
          dataEmissao,
          almoxId: Number(almoxId),
          itens: linhasProntas.map((l) => ({
            produtoId: l.produto!.id,
            quantidade: lerQuantidade(l.quantidade),
            valorUnitario: Number(l.valorUnitario),
          })),
          parcelas: pagamento.paraEnviar,
          rascunhoId: rascunho.id,
        })
      ).data;
    },
    onSuccess: (nota) => {
      guarda.encerrar();
      try {
        localStorage.setItem(ALMOX_LEMBRADO, almoxId);
      } catch {
        // Só não lembra da próxima vez.
      }
      void qc.invalidateQueries({ queryKey: ['almoxarifado'] });
      onLancada(nota);
    },
    onError: () => guarda.retomar(),
  });

  function descartar() {
    if (!window.confirm('Descartar este rascunho? O que foi preenchido se perde.')) return;
    void guarda.descartar().then(onFechar, () => undefined);
  }

  function mudarLinha(chave: string, parte: Partial<LinhaDeProduto>) {
    setLinhas((atual) => atual.map((l) => (l.chave === chave ? { ...l, ...parte } : l)));
  }

  const linhaAberta = linhas.find((l) => l.chave === aberta) ?? linhas[linhas.length - 1];

  /** Abre um item da lista; a linha que ficou sem produto some. */
  function abrir(chave: string) {
    setLinhas((atual) => atual.filter((l) => l.produto || l.chave === chave));
    setAberta(chave);
  }

  function outroProduto() {
    const nova = novaLinha();
    setLinhas((atual) => [...atual, nova]);
    setAberta(nova.chave);
  }

  /** Tirar o que está aberto deixa a procura pronta para o próximo. */
  function tirar(chave: string) {
    const resto = linhas.filter((l) => l.chave !== chave);
    if (chave !== linhaAberta.chave) {
      setLinhas(resto);
      return;
    }
    const vazia = resto.find((l) => !l.produto) ?? novaLinha();
    setLinhas(resto.includes(vazia) ? resto : [...resto, vazia]);
    setAberta(vazia.chave);
  }

  const itens = (
    <ItensDaNota
      linhas={linhasProntas}
      aberta={linhaAberta.chave}
      total={total}
      onAbrir={abrir}
      onTirar={tirar}
    />
  );

  return (
    <Janela
      titulo="Lançar nota fiscal"
      onFechar={onFechar}
      guardaSozinha={!guarda.erro}
      media
    >
      <FormularioEmPassos>
      {/* No computador, o formulário à esquerda e o que já entrou à direita. */}
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_19rem] md:items-start md:gap-5">
        <div className="min-w-0">
        <div className="grid max-w-2xl grid-cols-1 gap-3">
          <EscolherFornecedor fornecedor={fornecedor} onEscolher={setFornecedor} />

          <div>
            <label className="rotulo" htmlFor="nota-numero">
              Nº da nota fiscal
            </label>
            <input
              id="nota-numero"
              value={numeroNota}
              onChange={(e) => setNumeroNota(e.target.value.slice(0, 40))}
              className="campo num"
              inputMode="numeric"
              autoComplete="off"
            />
          </div>

          <div>
            <label className="rotulo" htmlFor="nota-emissao">
              Data de emissão
            </label>
            <CampoDeData
              id="nota-emissao"
              valor={dataEmissao}
              max={hojeIso()}
              onChange={(v) => v && setDataEmissao(v)}
            />
          </div>

          {almoxarifados.length > 1 && (
            <div>
              <label className="rotulo" htmlFor="nota-almox">
                Entra em qual almoxarifado
              </label>
              <select
                id="nota-almox"
                value={almoxId}
                onChange={(e) => setAlmoxId(e.target.value)}
                className="campo"
              >
                {almoxarifados.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div
          className="mt-4 max-w-2xl"
          data-passo="Produtos"
          data-passo-valor={`${linhasProntas.length} produto(s) · ${formatBRL(total)}`}
        >
          <div className="rotulo">Produtos da nota</div>
          <LinhaDoProduto
            key={linhaAberta.chave}
            linha={linhaAberta}
            jaEscolhidos={linhasProntas.map((l) => l.produto!.id)}
            onMudar={(parte) => mudarLinha(linhaAberta.chave, parte)}
          />
          <button
            type="button"
            onClick={outroProduto}
            disabled={!linhaAberta.produto}
            className="btn btn-ferramenta btn-p mt-2"
          >
            + Outro produto
          </button>
          {/* No celular não há lado: a lista vem logo abaixo. */}
          {celular && <div className="mt-3">{itens}</div>}
        </div>

        <div className="mt-5 grid max-w-2xl grid-cols-1 gap-3" data-passo="Pagamento">
          <CamposDoPagamento pagamento={pagamento} podeSemConta />
        </div>
        </div>
        {!celular && <aside className="md:sticky md:top-0">{itens}</aside>}
      </div>

        {lancar.isError && (
          <div className="mt-4">
            <Aviso tom="erro">{mensagemErro(lancar.error)}</Aviso>
          </div>
        )}

        <div
          className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-tinta-200 pt-4"
          data-passo-falta={falta ?? undefined}
        >
          <div className="mr-auto text-xs text-tinta-500">
            {falta && <div>{falta}</div>}
            {guarda.erro ? (
              <div className="text-rose-600">O rascunho não foi guardado: {guarda.erro}</div>
            ) : (
              temOQueGuardar(conteudo) && <div>Se fechar sem lançar, fica como rascunho.</div>
            )}
          </div>
          {(rascunho.guardado || temOQueGuardar(conteudo)) && (
            <button
              type="button"
              onClick={descartar}
              disabled={lancar.isPending}
              className="btn btn-alerta"
            >
              Descartar
            </button>
          )}
          <button type="button" onClick={onFechar} className="btn btn-neutro">
            Fechar
          </button>
          <button
            type="button"
            onClick={() => lancar.mutate()}
            disabled={!!falta || lancar.isPending || !almoxId}
            className="btn btn-primario"
          >
            {lancar.isPending ? 'Lançando no IXC…' : 'Lançar nota'}
          </button>
        </div>
      </FormularioEmPassos>
    </Janela>
  );
}

/**
 * As parcelas de uma nota, no lançamento e na edição. Elas se refazem quando
 * muda o que as define; o que se acertou à mão numa delas vale até lá —
 * inclusive o que veio do rascunho ou da nota já lançada.
 */
function usePagamento(total: number, inicial: PagamentoDaNota) {
  const [quantas, setQuantas] = useState(inicial.quantas);
  const [primeiroVencimento, setPrimeiroVencimento] = useState(inicial.primeiroVencimento);
  const [intervalo, setIntervalo] = useState<IntervaloDasParcelas>(inicial.intervalo);
  const [parcelas, setParcelas] = useState(inicial.parcelas);

  const define = `${total}|${quantas}|${primeiroVencimento}|${intervalo}`;
  const feitasDe = useRef<string | null>(null);
  if (feitasDe.current === null) {
    feitasDe.current = inicial.parcelas.length > 0 ? define : '';
  }
  useEffect(() => {
    if (feitasDe.current === define) return;
    feitasDe.current = define;
    setParcelas(dividirEmParcelas(total, quantas, primeiroVencimento, intervalo));
  }, [define, total, quantas, primeiroVencimento, intervalo]);

  const soma = Math.round(parcelas.reduce((s, p) => s + Number(p.valor || 0), 0) * 100) / 100;
  const falta =
    quantas === 0
      ? null
      : !(total > 0)
        ? 'Nota de valor zero não tem parcela: escolha "Sem conta a pagar".'
        : Math.abs(soma - total) >= 0.005
          ? `As parcelas somam ${formatBRL(soma)}, e a nota, ${formatBRL(total)}.`
          : parcelas.some((p) => !p.vencimento)
            ? 'Cada parcela precisa do vencimento.'
            : null;

  return {
    total,
    quantas,
    setQuantas,
    primeiroVencimento,
    setPrimeiroVencimento,
    intervalo,
    setIntervalo,
    parcelas,
    setParcelas,
    falta,
    /** Como vão ao servidor. */
    paraEnviar:
      quantas === 0
        ? []
        : parcelas.map((p) => ({ vencimento: p.vencimento, valor: Number(p.valor) })),
  };
}

function CamposDoPagamento({
  pagamento,
  podeSemConta = false,
}: {
  pagamento: ReturnType<typeof usePagamento>;
  /** Só no lançamento: depois, quem diz que não há conta é o financeiro. */
  podeSemConta?: boolean;
}) {
  const {
    total,
    quantas,
    setQuantas,
    primeiroVencimento,
    setPrimeiroVencimento,
    intervalo,
    setIntervalo,
    parcelas,
    setParcelas,
  } = pagamento;
  return (
    <>
      <div>
        <label className="rotulo" htmlFor="nota-parcelas">
          Pagamento
        </label>
        <select
          id="nota-parcelas"
          value={quantas}
          onChange={(e) => setQuantas(Number(e.target.value))}
          className="campo"
        >
          {podeSemConta && <option value={0}>Sem conta a pagar</option>}
          <option value={1}>1 parcela</option>
          {Array.from({ length: Math.max(11, quantas - 1) }, (_, i) => i + 2).map((n) => (
            <option key={n} value={n}>
              {n} parcelas
            </option>
          ))}
        </select>
      </div>

      {quantas > 0 && (
        <div>
          <label className="rotulo" htmlFor="nota-vencimento">
            {quantas === 1 ? 'Vencimento' : 'Vencimento da primeira'}
          </label>
          <CampoDeData
            id="nota-vencimento"
            valor={primeiroVencimento}
            onChange={(v) => v && setPrimeiroVencimento(v)}
          />
        </div>
      )}

      {quantas > 1 && (
        <div>
          <label className="rotulo" htmlFor="nota-intervalo">
            As outras vencem
          </label>
          <select
            id="nota-intervalo"
            value={intervalo}
            onChange={(e) => setIntervalo(e.target.value as IntervaloDasParcelas)}
            className="campo"
          >
            <option value="mensal">
              Todo dia {Number(primeiroVencimento.slice(8, 10))} de cada mês
            </option>
            <option value="30">De 30 em 30 dias</option>
            <option value="15">De 15 em 15 dias</option>
          </select>
        </div>
      )}

      {quantas > 1 && parcelas.length > 0 && (
        <div>
          <div className="rotulo">Parcelas</div>
          <div className="space-y-2">
            {parcelas.map((p, n) => (
              <div key={n} className="flex items-center gap-2">
                <span className="num w-10 shrink-0 text-xs text-tinta-500">
                  {n + 1}/{parcelas.length}
                </span>
                <CampoDeData
                  valor={p.vencimento}
                  onChange={(v) =>
                    v &&
                    setParcelas((atual) =>
                      atual.map((x, i) => (i === n ? { ...x, vencimento: v } : x)),
                    )
                  }
                />
                <CampoDinheiro
                  valor={p.valor}
                  onChange={(v) =>
                    // As de baixo se refazem para fechar a nota; as de cima ficam.
                    setParcelas((atual) => ajustarAbaixo(atual, n, v, total))
                  }
                  className="campo num w-32 shrink-0"
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Datas, valores e quantas parcelas de uma nota que ainda aguarda o
 * financeiro. A compra que já está no IXC não é tocada.
 */
function EditarParcelas({
  nota,
  onFechar,
  onSalvas,
}: {
  nota: NotaDeCompra;
  onFechar: () => void;
  onSalvas: () => void;
}) {
  const qc = useQueryClient();
  const pagamento = usePagamento(nota.valorTotal, pagamentoDaNota(nota));

  const salvar = useMutation({
    mutationFn: async () =>
      api.put(`/almoxarifado/notas/${nota.id}/parcelas`, { parcelas: pagamento.paraEnviar }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['almoxarifado', 'notas'] });
      void qc.invalidateQueries({ queryKey: ['notas-de-compra'] });
      onSalvas();
    },
    // O financeiro pode ter decidido a nota nesse meio tempo: a lista relê.
    onError: () => void qc.invalidateQueries({ queryKey: ['almoxarifado', 'notas'] }),
  });

  return (
    <Janela titulo={`Parcelas da NF ${nota.numeroNota}`} onFechar={onFechar}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
        <span className="font-semibold text-tinta-900">{nota.fornecedor.nome}</span>
        <span className="text-tinta-600">
          Total da nota <strong className="valor">{formatBRL(nota.valorTotal)}</strong>
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3">
        <CamposDoPagamento pagamento={pagamento} />
      </div>

      {salvar.isError && (
        <div className="mt-4">
          <Aviso tom="erro">{mensagemErro(salvar.error)}</Aviso>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-tinta-200 pt-4">
        {pagamento.falta && (
          <span className="mr-auto text-xs text-tinta-500">{pagamento.falta}</span>
        )}
        <button type="button" onClick={onFechar} className="btn btn-neutro">
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => salvar.mutate()}
          disabled={!!pagamento.falta || salvar.isPending}
          className="btn btn-primario"
        >
          {salvar.isPending ? 'Salvando…' : 'Salvar parcelas'}
        </button>
      </div>
    </Janela>
  );
}

function EscolherFornecedor({
  fornecedor,
  onEscolher,
}: {
  fornecedor: { id: number; nome: string } | null;
  onEscolher: (f: { id: number; nome: string } | null) => void;
}) {
  const [termo, setTermo] = useState('');
  const busca = useAtrasado(termo.trim());
  const fornecedores = useQuery({
    queryKey: ['almoxarifado', 'fornecedores', busca],
    queryFn: async () =>
      (await api.get<FornecedorIxc[]>('/almoxarifado/fornecedores', { params: { busca } })).data,
    enabled: !fornecedor && busca.length >= 2,
  });

  return (
    <div>
      <label className="rotulo" htmlFor="nota-fornecedor">
        Fornecedor
      </label>
      {fornecedor ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-tinta-200 px-3 py-1.5">
          <span className="text-sm text-tinta-800">{fornecedor.nome}</span>
          <button type="button" onClick={() => onEscolher(null)} className="btn btn-ferramenta btn-p">
            Trocar
          </button>
        </div>
      ) : (
        <>
          <input
            id="nota-fornecedor"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            className="campo"
            placeholder="Nome ou CNPJ"
            autoComplete="off"
            required
          />
          {fornecedores.isLoading && <p className="ajuda">Procurando…</p>}
          {fornecedores.isError && (
            <p className="mt-1 text-xs text-rose-600">{mensagemErro(fornecedores.error)}</p>
          )}
          {fornecedores.data && fornecedores.data.length === 0 && (
            <p className="ajuda">Nenhum fornecedor com esse nome.</p>
          )}
          {fornecedores.data && fornecedores.data.length > 0 && (
            <div className="mt-1 max-h-44 overflow-y-auto rolagem-fina rounded-xl border border-tinta-200">
              {fornecedores.data.map((f) => (
                <button
                  key={f.idFornecedor}
                  type="button"
                  onClick={() => {
                    onEscolher({ id: f.idFornecedor, nome: f.nome });
                    setTermo('');
                  }}
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-tinta-100"
                >
                  {f.nome}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface ProdutoAchado {
  produtoId: number;
  descricao: string;
  patrimonio: boolean;
}

/** O que já está na nota, em linhas curtas: tocar numa abre-a para acertar. */
function ItensDaNota({
  linhas,
  aberta,
  total,
  onAbrir,
  onTirar,
}: {
  linhas: LinhaDeProduto[];
  aberta: string;
  total: number;
  onAbrir: (chave: string) => void;
  onTirar: (chave: string) => void;
}) {
  return (
    <div className="rounded-xl border border-tinta-200">
      <div className="flex justify-between border-b border-tinta-200 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-tinta-500">
        <span>Itens da nota</span>
        <span className="num">{linhas.length}</span>
      </div>
      {linhas.length === 0 ? (
        <p className="px-3 py-4 text-center text-xs text-tinta-400">
          Os produtos adicionados aparecem aqui.
        </p>
      ) : (
        <ul className="rolagem-fina max-h-96 divide-y divide-tinta-200 overflow-y-auto">
          {linhas.map((l) => {
            const q = lerQuantidade(l.quantidade);
            const falta = !(q > 0)
              ? 'falta a quantidade'
              : l.valorUnitario === ''
                ? 'falta o valor'
                : null;
            return (
              <li
                key={l.chave}
                className={`flex items-stretch ${l.chave === aberta ? 'bg-brand-500/10' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => onAbrir(l.chave)}
                  className="min-w-0 flex-1 py-1.5 pl-3 text-left"
                  title={`${l.produto!.descricao} — tocar para acertar`}
                >
                  <span className="block truncate text-xs font-semibold text-tinta-800">
                    {l.produto!.descricao}
                  </span>
                  <span className="flex justify-between gap-2 text-[11px] text-tinta-500">
                    {falta ? (
                      <span className="text-amber-600">{falta}</span>
                    ) : (
                      // A quantidade como foi entendida: "100.000" aqui é cem mil.
                      <span className="num truncate">
                        {q.toLocaleString('pt-BR', { maximumFractionDigits: 5 })}{' '}
                        {l.produto!.unidade} × {formatPrecoUnitario(l.valorUnitario)}
                      </span>
                    )}
                    <span className="num shrink-0 text-tinta-800">
                      {formatBRL(totalDaLinha(l))}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onTirar(l.chave)}
                  className="shrink-0 px-2.5 text-base text-tinta-400 hover:text-rose-600"
                  title="Tirar da nota"
                  aria-label={`Tirar ${l.produto!.descricao} da nota`}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex items-baseline justify-between border-t border-tinta-200 px-3 py-2 text-xs text-tinta-500">
        <span>Total da nota</span>
        <strong className="valor text-sm">{formatBRL(total)}</strong>
      </div>
    </div>
  );
}

/** Um produto da nota: procurar pelo nome ou código, quantidade e valor. */
function LinhaDoProduto({
  linha,
  jaEscolhidos,
  onMudar,
}: {
  linha: LinhaDeProduto;
  jaEscolhidos: number[];
  onMudar: (parte: Partial<LinhaDeProduto>) => void;
}) {
  const [termo, setTermo] = useState('');
  const busca = useAtrasado(termo.trim());
  const achados = useQuery({
    queryKey: ['almoxarifado', 'conferencia', 'produtos', busca],
    queryFn: async () =>
      (
        await api.get<ProdutoAchado[]>('/almoxarifado/conferencia/produtos', {
          params: { busca },
        })
      ).data,
    enabled: !linha.produto && busca.length >= 2,
  });

  // O valor já vem com o preço do cadastro: na maior parte das notas é ele.
  const escolher = useMutation({
    mutationFn: async (p: ProdutoAchado) => {
      const detalhe = await api
        .get<{ precoBase: number; unidade: string | null }>(`/almoxarifado/produtos/${p.produtoId}`)
        .then((r) => r.data)
        .catch(() => null);
      return { p, detalhe };
    },
    onSuccess: ({ p, detalhe }) => {
      onMudar({
        produto: { id: p.produtoId, descricao: p.descricao, unidade: detalhe?.unidade ?? null },
        valorUnitario:
          linha.valorUnitario || (detalhe && detalhe.precoBase > 0 ? detalhe.precoBase.toFixed(2) : ''),
      });
      setTermo('');
    },
  });

  if (!linha.produto) {
    const lista = (achados.data ?? []).filter((p) => !jaEscolhidos.includes(p.produtoId));
    return (
      <div className="rounded-xl border border-tinta-200 p-2">
        <input
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          className="campo"
          placeholder="Procurar o produto pelo nome ou código"
          autoComplete="off"
        />
        {(achados.isLoading || escolher.isPending) && <p className="ajuda">Procurando…</p>}
        {achados.data && lista.length === 0 && <p className="ajuda">Nenhum produto com esse nome.</p>}
        {lista.length > 0 && !escolher.isPending && (
          <div className="mt-1 max-h-44 overflow-y-auto rolagem-fina rounded-xl border border-tinta-200">
            {lista.map((p) => (
              <button
                key={p.produtoId}
                type="button"
                onClick={() => escolher.mutate(p)}
                className="block w-full px-3 py-2 text-left text-sm hover:bg-tinta-100"
              >
                {p.descricao}
                <span className="num ml-2 text-xs text-tinta-400">{p.produtoId}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-tinta-200 p-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 truncate text-[13px] font-semibold text-tinta-900">
          {linha.produto.descricao}
          <span className="num ml-2 text-[11px] font-normal text-tinta-400">{linha.produto.id}</span>
        </div>
        <button
          type="button"
          onClick={() => onMudar({ produto: null })}
          className="btn btn-ferramenta btn-p shrink-0"
        >
          Trocar
        </button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-0.5 text-[11px] text-tinta-500">
          Quantidade{linha.produto.unidade ? ` (${linha.produto.unidade})` : ''}
          <input
            value={linha.quantidade}
            onChange={(e) => onMudar({ quantidade: e.target.value.replace(/[^\d.,]/g, '') })}
            className="campo num w-28"
            inputMode="decimal"
            autoComplete="off"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-[11px] text-tinta-500">
          Valor de cada
          <CampoDinheiro
            valor={linha.valorUnitario}
            onChange={(v) => onMudar({ valorUnitario: v })}
            className="campo num w-32"
            placeholder="0,0000"
            // O drop se compra por fração de centavo: R$ 0,4599 o metro.
            casas={4}
          />
        </label>
        <span className="num ml-auto pb-1.5 text-[13px] text-tinta-700">
          {formatBRL(totalDaLinha(linha))}
        </span>
      </div>
    </div>
  );
}

/** O valor, meio segundo depois de a pessoa parar de digitar. */
function useAtrasado(valor: string): string {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), 350);
    return () => clearTimeout(t);
  }, [valor]);
  return atrasado;
}
