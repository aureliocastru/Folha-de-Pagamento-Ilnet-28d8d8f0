import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CampoDeData } from '../../components/CampoDeData';
import {
  Aviso,
  Bloco,
  CabecalhoPagina,
  CampoDinheiro,
  Carregando,
  Janela,
  Pagina,
  Selo,
  Vazio,
} from '../../components/ui';
import { api, mensagemErro } from '../../lib/api';
import { formatBRL, formatData } from '../../lib/format';
import type { CaixaIxc } from '../../lib/types';

/** Um título de Receitas Diversas, como a API devolve. */
interface BoletoAvulso {
  id: number;
  valor: number;
  valorAberto: number;
  valorRecebido: number;
  emissao: string | null;
  vencimento: string | null;
  pagamento: string | null;
  status: string;
  descricao: string;
  carteira: number | null;
  contrato: number | null;
  tipoRecebimento: string;
}

/** Hoje, em "AAAA-MM-DD". */
function diaDeHoje(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const emAberto = (b: BoletoAvulso) => b.status === 'A' || b.status === 'P';

function SeloDoStatus({ b }: { b: BoletoAvulso }) {
  if (b.status === 'R') return <Selo pequeno tom="pago">recebido</Selo>;
  if (b.status === 'C') return <Selo pequeno tom="neutro">cancelado</Selo>;
  if (b.status === 'P') return <Selo pequeno tom="atencao">parcial</Selo>;
  const vencido = !!b.vencimento && b.vencimento < diaDeHoje();
  return (
    <Selo pequeno tom={vencido ? 'erro' : 'info'}>
      {vencido ? 'vencido' : 'em aberto'}
    </Selo>
  );
}

/**
 * Gerar boleto: o título avulso no cliente "Receitas Diversas" do IXC
 * (carteira 12, modopay PIX), e o "Receber" dele quando o dinheiro entra —
 * o mesmo que se faz no financeiro do cliente lá, sem abrir o IXC.
 */
export function GerarBoleto() {
  return (
    <Pagina>
      <CabecalhoPagina
        secao="Gerar Boleto"
        titulo="Boleto avulso em Receitas Diversas"
      />
      <NovoBoleto />
      <BoletosGerados />
    </Pagina>
  );
}

function NovoBoleto() {
  const qc = useQueryClient();
  const [valor, setValor] = useState('');
  const [vencimento, setVencimento] = useState(diaDeHoje);
  const [descricao, setDescricao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [gerado, setGerado] = useState<BoletoAvulso | null>(null);

  const gerar = useMutation({
    mutationFn: async () =>
      (
        await api.post<BoletoAvulso>('/boletos', {
          valor: Number(valor),
          vencimento,
          descricao: descricao.trim(),
        })
      ).data,
    onSuccess: (b) => {
      setValor('');
      setDescricao('');
      setVencimento(diaDeHoje());
      setErro(null);
      setGerado(b);
      void qc.invalidateQueries({ queryKey: ['boletos'] });
    },
    onError: (e) => {
      setGerado(null);
      setErro(mensagemErro(e));
    },
  });

  const quanto = Number(valor) || 0;
  const falta =
    quanto <= 0
      ? 'Informe o valor.'
      : !vencimento
        ? 'Informe o vencimento.'
        : vencimento < diaDeHoje()
          ? 'O vencimento não pode ser antes de hoje.'
          : !descricao.trim()
            ? 'Diga do que é o boleto.'
            : null;

  return (
    <Bloco titulo="Novo boleto" className="surgir mb-5">
      <div className="grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="rotulo" htmlFor="boleto-valor">
            Valor
          </label>
          <CampoDinheiro id="boleto-valor" valor={valor} onChange={setValor} />
        </div>
        <div>
          <label className="rotulo" htmlFor="boleto-vencimento">
            Vencimento
          </label>
          <CampoDeData
            id="boleto-vencimento"
            className="campo"
            valor={vencimento}
            min={diaDeHoje()}
            onChange={setVencimento}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="boleto-descricao">
            Do que é
          </label>
          <input
            id="boleto-descricao"
            className="campo"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="ex.: devolução malharia, venda de sucata"
            maxLength={250}
            autoComplete="off"
          />
          <p className="ajuda">
            Vai na observação do título. Cliente Receitas Diversas, contrato
            5599, carteira 12.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => gerar.mutate()}
          disabled={!!falta || gerar.isPending}
          className="btn btn-acao"
          title={falta ?? 'Cria o título no IXC'}
        >
          {gerar.isPending ? 'Gerando no IXC…' : 'Gerar boleto'}
        </button>
        {falta ? (
          <span className="text-sm text-amber-600">{falta}</span>
        ) : (
          <span className="text-sm text-tinta-500">
            Boleto de <span className="valor">{formatBRL(quanto)}</span>,
            vence em {formatData(vencimento)}.
          </span>
        )}
      </div>

      {erro && (
        <div className="mt-3">
          <Aviso tom="erro">{erro}</Aviso>
        </div>
      )}
      {gerado && (
        <div className="mt-3">
          <Aviso tom="pago">
            Boleto <span className="valor">#{gerado.id}</span> gerado no IXC:{' '}
            {formatBRL(gerado.valor)}, vence em {formatData(gerado.vencimento)}.
          </Aviso>
        </div>
      )}
    </Bloco>
  );
}

function BoletosGerados() {
  const [soAbertos, setSoAbertos] = useState(true);
  const [recebendo, setRecebendo] = useState<BoletoAvulso | null>(null);
  const [recebido, setRecebido] = useState<BoletoAvulso | null>(null);

  const lista = useQuery({
    queryKey: ['boletos', 'lista'],
    queryFn: async () =>
      (
        await api.get<{ boletos: BoletoAvulso[]; formas: Record<string, string> }>(
          '/boletos',
        )
      ).data,
  });

  const boletos = (lista.data?.boletos ?? []).filter(
    (b) => !soAbertos || emAberto(b),
  );

  return (
    <Bloco
      titulo="Boletos de Receitas Diversas"
      className="surgir"
      acao={
        <label className="flex items-center gap-2 text-sm text-tinta-500">
          <input
            type="checkbox"
            checked={soAbertos}
            onChange={(e) => setSoAbertos(e.target.checked)}
          />
          Só em aberto
        </label>
      }
    >
      {recebido && (
        <Aviso tom={recebido.status === 'R' ? 'pago' : 'atencao'}>
          {recebido.status === 'R'
            ? `Boleto #${recebido.id} recebido no IXC.`
            : `O IXC aceitou a baixa do boleto #${recebido.id}, mas ele ainda aparece como "${recebido.status}" — confira lá.`}
        </Aviso>
      )}
      {lista.isLoading && <Carregando texto="Lendo os boletos no IXC…" />}
      {lista.isError && <Aviso tom="erro">{mensagemErro(lista.error)}</Aviso>}
      {lista.data && boletos.length === 0 && (
        <Vazio titulo={soAbertos ? 'Nenhum boleto em aberto' : 'Nenhum boleto'}>
          Os boletos gerados aqui aparecem nesta lista, prontos para receber.
        </Vazio>
      )}
      {boletos.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr>
                <th className="th">ID</th>
                <th className="th">Do que é</th>
                <th className="th">Emissão</th>
                <th className="th">Vencimento</th>
                <th className="th text-right">Valor</th>
                <th className="th">Situação</th>
                <th className="th text-right">Ação</th>
              </tr>
            </thead>
            <tbody>
              {boletos.map((b) => (
                <tr key={b.id} className="linha">
                  <td className="td num">{b.id}</td>
                  <td className="td text-tinta-800">{b.descricao || '—'}</td>
                  <td className="td num whitespace-nowrap">{formatData(b.emissao)}</td>
                  <td className="td num whitespace-nowrap">{formatData(b.vencimento)}</td>
                  <td className="td text-right">
                    <span className="valor">{formatBRL(b.valor)}</span>
                  </td>
                  <td className="td">
                    <SeloDoStatus b={b} />
                    {b.status === 'R' && b.pagamento && (
                      <div className="text-xs text-tinta-400">
                        em {formatData(b.pagamento)}
                      </div>
                    )}
                  </td>
                  <td className="td text-right">
                    {emAberto(b) && (
                      <button
                        type="button"
                        className="btn btn-primario"
                        onClick={() => {
                          setRecebido(null);
                          setRecebendo(b);
                        }}
                      >
                        Receber
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {recebendo && (
        <Receber
          boleto={recebendo}
          formas={lista.data?.formas ?? {}}
          onFechar={() => setRecebendo(null)}
          onRecebido={(b) => {
            setRecebendo(null);
            setRecebido(b);
          }}
        />
      )}
    </Bloco>
  );
}

/** A baixa: só a conta é obrigatória; a data já vem com o vencimento. */
function Receber({
  boleto,
  formas,
  onFechar,
  onRecebido,
}: {
  boleto: BoletoAvulso;
  formas: Record<string, string>;
  onFechar: () => void;
  onRecebido: (b: BoletoAvulso) => void;
}) {
  const qc = useQueryClient();
  const aberto = boleto.valorAberto > 0 ? boleto.valorAberto : boleto.valor;
  const [contaId, setContaId] = useState('');
  const [data, setData] = useState(boleto.vencimento ?? diaDeHoje());
  const [tipo, setTipo] = useState('T');
  const [valor, setValor] = useState(aberto.toFixed(2));
  const [erro, setErro] = useState<string | null>(null);

  const contas = useQuery({
    queryKey: ['boletos', 'contas'],
    queryFn: async () =>
      (await api.get<{ contas: CaixaIxc[] }>('/boletos/contas')).data,
  });

  const receber = useMutation({
    mutationFn: async () =>
      (
        await api.post<BoletoAvulso>(`/boletos/${boleto.id}/receber`, {
          contaId: Number(contaId),
          data,
          tipo,
          valor: Number(valor),
        })
      ).data,
    onSuccess: (b) => {
      void qc.invalidateQueries({ queryKey: ['boletos', 'lista'] });
      onRecebido(b);
    },
    onError: (e) => setErro(mensagemErro(e)),
  });

  const quanto = Number(valor) || 0;
  const falta = !contaId
    ? 'Escolha a conta que recebeu.'
    : !data
      ? 'Informe a data.'
      : quanto <= 0
        ? 'Informe o valor recebido.'
        : null;

  return (
    <Janela titulo={`Receber boleto #${boleto.id}`} onFechar={onFechar}>
      <p className="mb-3 text-sm text-tinta-500">
        {boleto.descricao || 'Receitas Diversas'} ·{' '}
        <span className="valor">{formatBRL(aberto)}</span> · vence{' '}
        {formatData(boleto.vencimento)}
      </p>
      {contas.isLoading && <Carregando texto="Lendo as contas no IXC…" />}
      {contas.isError && <Aviso tom="erro">{mensagemErro(contas.error)}</Aviso>}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="rotulo" htmlFor="receber-conta">
            Conta que recebeu
          </label>
          <select
            id="receber-conta"
            className="campo"
            value={contaId}
            onChange={(e) => setContaId(e.target.value)}
          >
            <option value="">Escolha a conta</option>
            {(contas.data?.contas ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="receber-data">
            Data
          </label>
          <CampoDeData
            id="receber-data"
            className="campo"
            valor={data}
            onChange={setData}
          />
        </div>
        <div>
          <label className="rotulo" htmlFor="receber-tipo">
            Como entrou
          </label>
          <select
            id="receber-tipo"
            className="campo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
          >
            {Object.entries(formas).map(([codigo, rotulo]) => (
              <option key={codigo} value={codigo}>
                {rotulo}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="receber-valor">
            Valor recebido
          </label>
          <CampoDinheiro id="receber-valor" valor={valor} onChange={setValor} />
          {quanto > 0 && Math.abs(quanto - aberto) >= 0.005 && (
            <p className="ajuda">
              {quanto > aberto
                ? `${formatBRL(quanto - aberto)} a mais entra como acréscimo.`
                : `${formatBRL(aberto - quanto)} a menos entra como desconto.`}
            </p>
          )}
        </div>
      </div>

      {erro && (
        <div className="mt-3">
          <Aviso tom="erro">{erro}</Aviso>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-acao"
          disabled={!!falta || receber.isPending}
          onClick={() => receber.mutate()}
          title={falta ?? 'Dá baixa no título no IXC'}
        >
          {receber.isPending ? 'Baixando no IXC…' : 'Receber'}
        </button>
        <button type="button" className="btn btn-neutro" onClick={onFechar}>
          Cancelar
        </button>
        {falta && <span className="text-sm text-amber-600">{falta}</span>}
      </div>
    </Janela>
  );
}
