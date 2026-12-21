import { formatDataIxc, semAcento } from '../ixc/ixc.financeiro';
import { parseIxcDecimal, parseIxcId } from '../ixc/ixc.parse';

/**
 * Onde moram, no IXC, os boletos avulsos que a empresa emite: o cliente
 * "Receitas Diversas" (1623) — devolução da malharia, venda de sucata, o
 * dinheiro que entra e não é mensalidade de ninguém.
 *
 * Os números foram lidos dos títulos que a tela do IXC já cria ali (891337,
 * 891338 em 16/12/2026), e não chutados:
 *
 *  - `contratoAvulso` 5599 é o "Contrato" que a grade do financeiro do cliente
 *    mostra. Vai em `id_contrato_avulso`, como nos títulos de lá; o
 *    `id_contrato` fica "0". Ligar o título ao contrato de verdade o poria na
 *    régua de bloqueio do contrato, e um boleto avulso vencido não pode
 *    bloquear nada;
 *  - `carteira` 12 é a "modopay PIX": o título nasce pagável por PIX;
 *  - `planoDeContas` 174 é a conta de receita em que esses títulos caem.
 */
export const RECEITAS_DIVERSAS = {
  clienteId: 1623,
  contratoAvulso: 5599,
  carteira: 12,
  planoDeContas: 174,
  filialId: 1,
} as const;

/** Um título de Receitas Diversas, do jeito que a tela mostra. */
export interface BoletoAvulso {
  id: number;
  valor: number;
  valorAberto: number;
  valorRecebido: number;
  emissao: string | null;
  vencimento: string | null;
  pagamento: string | null;
  /** A aberto, P parcial, R recebido, C cancelado — o código do IXC. */
  status: string;
  descricao: string;
  carteira: number | null;
  contrato: number | null;
  tipoRecebimento: string;
}

/** "2026-12-16" do IXC, ou null para vazio e "0000-00-00". */
function dia(valor: unknown): string | null {
  const s = String(valor ?? '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !s.startsWith('0000') ? s : null;
}

export function mapBoletoAvulso(raw: Record<string, unknown>): BoletoAvulso | null {
  const id = parseIxcId(raw.id);
  if (id === null) return null;
  return {
    id,
    valor: parseIxcDecimal(raw.valor),
    valorAberto: parseIxcDecimal(raw.valor_aberto),
    valorRecebido: parseIxcDecimal(raw.valor_recebido),
    emissao: dia(raw.data_emissao),
    vencimento: dia(raw.data_vencimento),
    pagamento: dia(raw.pagamento_data),
    status: String(raw.status ?? '').trim().toUpperCase(),
    descricao: String(raw.obs ?? '').trim(),
    carteira: parseIxcId(raw.id_carteira_cobranca),
    contrato: parseIxcId(raw.id_contrato_avulso) ?? parseIxcId(raw.id_contrato),
    tipoRecebimento: String(raw.tipo_recebimento ?? '').trim(),
  };
}

/** "AAAA-MM-DD" para Date UTC — o formato que o resto do app usa. */
export function diaParaDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Como o valor vai no corpo do título.
 *
 * O `fn_apagar` deste app recebe "1234.56" e guarda certo. O `fn_areceber`
 * não tem exemplo nosso ainda, e a máscara de moeda do IXC lê "32.00" como
 * 3200 em alguns formulários — por isso o serviço confere o título depois de
 * criado e, se o valor não bateu, apaga e tenta com vírgula. Ver
 * `BoletosService.gerar`.
 */
export type FormatoValor = 'ponto' | 'virgula';

export function valorNoFormato(valor: number, formato: FormatoValor): string {
  const s = (Math.round(valor * 100) / 100).toFixed(2);
  return formato === 'virgula' ? s.replace('.', ',') : s;
}

/** O corpo do POST /fn_areceber: um boleto avulso em Receitas Diversas. */
export function buildBoletoAvulsoPayload(
  input: { valor: number; vencimento: Date; emissao: Date; descricao: string },
  formato: FormatoValor = 'ponto',
): Record<string, string> {
  const r = RECEITAS_DIVERSAS;
  return {
    filial_id: String(r.filialId),
    id_cliente: String(r.clienteId),
    id_contrato: '0',
    id_contrato_avulso: String(r.contratoAvulso),
    id_carteira_cobranca: String(r.carteira),
    id_conta: String(r.planoDeContas),
    data_emissao: formatDataIxc(input.emissao),
    data_vencimento: formatDataIxc(input.vencimento),
    valor: valorNoFormato(input.valor, formato),
    documento: '',
    // Sem acento: o IXC grava o que mandamos como Latin-1 (ver `semAcento`).
    obs: semAcento(input.descricao).slice(0, 250),
    liberado: 'S',
    status: 'A',
    // "Regime contábil (Previsão)": os títulos que a tela cria aqui estão em S.
    previsao: 'S',
    tipo_cobranca: 'I',
    // Obrigatório no IXC ("Preencha Tipo de recebimento"). Os títulos da
    // carteira 12 (modopay PIX) estão todos como Pix.
    tipo_recebimento: 'Pix',
    nparcela: '1',
  };
}

/**
 * As formas da baixa, no código que o `fn_areceber_recebimentos_baixas_novo`
 * aceita — os mesmos que o app de cobrança já usa em produção para baixar
 * mensalidade. O Pix entra como transferência, como lá.
 */
export const FORMAS_RECEBIMENTO: Record<string, string> = {
  T: 'Pix / Transferência',
  D: 'Dinheiro',
  DP: 'Depósito',
  CD: 'Cartão de débito',
  C: 'Cartão de crédito',
  H: 'Cheque',
  B: 'Boleto',
};

/** Valor como a baixa do IXC espera: "1234,56". */
const br = (n: number) => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',');

/**
 * O corpo da baixa (o botão "Receber" do financeiro do cliente).
 *
 * `conta_` é a conta que recebe (caixa ou banco) e `id_conta` o planejamento
 * dela; crédito e débito iguais ao recebido. O que passou do valor do título
 * (juros, multa) vai em acréscimo e o que faltou em desconto — sem isso o IXC
 * leria um recebimento menor como baixa parcial e deixaria o resto aberto.
 */
export function buildBaixaBoletoPayload(input: {
  idReceber: number;
  contaId: number;
  planejamentoId: number;
  tipo: string;
  data: Date;
  valorTitulo: number;
  valorRecebido: number;
  historico: string;
}): Record<string, string> {
  const v = Math.round(input.valorTitulo * 100) / 100;
  const r = Math.round(input.valorRecebido * 100) / 100;
  return {
    filial_id: String(RECEITAS_DIVERSAS.filialId),
    id_receber: String(input.idReceber),
    conta_: String(input.contaId),
    id_conta: String(input.planejamentoId),
    tipo_recebimento: input.tipo,
    data: formatDataIxc(input.data),
    documento: '',
    valor_parcela: br(v),
    vacrescimo: br(r > v ? r - v : 0),
    vdesconto: br(r < v ? v - r : 0),
    pacrescimo: '',
    pdesconto: '',
    id_motivo_desconto: '',
    credito: br(r),
    debito: br(r),
    valor_total_recebido: br(r),
    historico: semAcento(input.historico).slice(0, 100),
    previsao: 'N',
    tipo_lanc: 'R',
  };
}
