/**
 * A nota fiscal de compra do almoxarifado, como a API a devolve, e as contas
 * que as duas telas dela fazem (a de lançar, no Almoxarifado, e a de
 * confirmar, no Contas a Pagar).
 */

export interface ItemDaNota {
  produtoId: number;
  descricao: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  /** O IXC aceitou este produto na compra. */
  entrou: boolean;
  motivo: string | null;
  /** É de patrimônio: o IXC cria uma peça por unidade. */
  patrimonio?: boolean;
  /** O número dado a cada peça que a nota criou — o que se marca no equipamento. */
  pecas?: Array<{ patrimonioId: number; numero: number | null; erro?: string }>;
}

/** "37871 a 37873", "37871, 37874" — os números da peça, como se diz ao almoxarife. */
export function numerosDasPecas(i: ItemDaNota): string {
  const ns = (i.pecas ?? []).flatMap((p) => (p.numero ? [p.numero] : [])).sort((a, b) => a - b);
  if (ns.length === 0) return '';
  const seguidos = ns.every((n, k) => k === 0 || n === ns[k - 1] + 1);
  return seguidos && ns.length > 2 ? `${ns[0]} a ${ns[ns.length - 1]}` : ns.join(', ');
}

/** Peças de patrimônio sem número: o IXC não criou, ou o número não colou. */
export function pecasSemNumero(i: ItemDaNota): number {
  if (!i.patrimonio || !i.entrou) return 0;
  const numeradas = (i.pecas ?? []).filter((p) => p.numero).length;
  return Math.max(0, Math.round(i.quantidade) - numeradas);
}

export interface ParcelaDaNota {
  /** "AAAA-MM-DD" */
  vencimento: string;
  valor: number;
  /** O título no IXC, quando a parcela já virou conta. */
  idFnApagar?: number | null;
}

export interface NotaDeCompra {
  id: string;
  numeroNota: string;
  fornecedor: { id: number; nome: string };
  dataEmissao: string;
  almoxarifado: string;
  valorTotal: number;
  /** A compra no IXC (Entradas › Compras). */
  entradaId: number;
  /** Null = a compra foi fechada no IXC; o texto diz por que ficou aberta. */
  compraAberta: string | null;
  itens: ItemDaNota[];
  parcelas: ParcelaDaNota[];
  situacao: 'AGUARDANDO' | 'CONFIRMADA' | 'RECUSADA' | 'SEM_CONTA';
  lancadaPor: string;
  lancadaEm: string;
  decididaPor: string | null;
  motivoDaRecusa: string | null;
  /** Null = as parcelas nunca foram editadas depois do lançamento. */
  editadaEm: string | null;
}

/** Um produto como está no formulário: quantidade e valor ainda como texto. */
export interface ItemDoFormulario {
  produto: { id: number; descricao: string; unidade: string | null };
  quantidade: string;
  /** Como o `CampoDinheiro` o dá: "12.50" ou "". */
  valorUnitario: string;
}

/** O pagamento como está nos campos da tela. */
export interface PagamentoDaNota {
  /** 0 = a nota não gera conta a pagar. */
  quantas: number;
  primeiroVencimento: string;
  intervalo: IntervaloDasParcelas;
  parcelas: Array<{ vencimento: string; valor: string }>;
}

/** Tudo o que se preenche numa nota — é o que o rascunho guarda. */
export interface ConteudoDaNota extends PagamentoDaNota {
  fornecedor: { id: number; nome: string } | null;
  numeroNota: string;
  dataEmissao: string;
  almoxId: string;
  itens: ItemDoFormulario[];
}

/** A nota fechada sem lançar. */
export interface RascunhoDeNota {
  id: string;
  dados: Partial<ConteudoDaNota>;
  atualizadoPor: string;
  atualizadoEm: string;
}

export function notaEmBranco(): ConteudoDaNota {
  return {
    fornecedor: null,
    numeroNota: '',
    dataEmissao: hojeIso(),
    almoxId: '',
    itens: [],
    quantas: 1,
    primeiroVencimento: hojeIso(),
    intervalo: 'mensal',
    parcelas: [],
  };
}

/** As parcelas da nota já lançada, de volta nos campos. */
export function pagamentoDaNota(n: NotaDeCompra): PagamentoDaNota {
  return {
    quantas: n.parcelas.length,
    primeiroVencimento: n.parcelas[0]?.vencimento ?? hojeIso(),
    intervalo: intervaloDas(n.parcelas.map((p) => p.vencimento)),
    parcelas: n.parcelas.map((p) => ({ vencimento: p.vencimento, valor: p.valor.toFixed(2) })),
  };
}

/** De quanto em quanto vencem; datas acertadas à mão contam como mensal. */
function intervaloDas(vencimentos: string[]): IntervaloDasParcelas {
  const [primeiro] = vencimentos;
  if (vencimentos.length < 2) return 'mensal';
  const dias = (['30', '15'] as const).find((d) =>
    vencimentos.every((v, i) => v === somarDias(primeiro, i * Number(d))),
  );
  return dias ?? 'mensal';
}

/** Formulário em branco não vira rascunho. */
export function temOQueGuardar(c: ConteudoDaNota): boolean {
  return !!(c.fornecedor || c.numeroNota.trim() || c.itens.length > 0);
}

/** Quantidade × valor, em centavos — como o servidor fecha cada produto. */
export function totalDaLinha(l: { quantidade: string; valorUnitario: string }): number {
  const q = lerQuantidade(l.quantidade);
  return Number.isFinite(q) ? Math.round(q * Number(l.valorUnitario || 0) * 100) / 100 : 0;
}

export function totalDasLinhas(
  linhas: Array<{ quantidade: string; valorUnitario: string }>,
): number {
  return Math.round(linhas.reduce((s, l) => s + totalDaLinha(l), 0) * 100) / 100;
}

/** Só a nota que o financeiro ainda não decidiu, e sem conta nenhuma criada. */
export function podeEditar(n: NotaDeCompra): boolean {
  return n.situacao === 'AGUARDANDO' && !n.parcelas.some((p) => p.idFnApagar);
}

/** Hoje, "AAAA-MM-DD", no fuso de quem está na tela. */
export function hojeIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dia}`;
}

/** O mesmo dia, `meses` à frente; dia 31 num mês de 30 vira o último dele. */
export function somarMeses(iso: string, meses: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const alvo = new Date(ano, mes - 1 + meses, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  const m = String(alvo.getMonth() + 1).padStart(2, '0');
  return `${alvo.getFullYear()}-${m}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

/** O mesmo dia, `dias` à frente. */
export function somarDias(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const d = new Date(ano, mes - 1, dia + dias);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * De quanto em quanto vencem as parcelas: todo mês no mesmo dia (o dia do
 * primeiro vencimento), de 30 em 30 dias ou de 15 em 15.
 */
export type IntervaloDasParcelas = 'mensal' | '30' | '15';

/**
 * O total dividido em parcelas iguais; os centavos que sobram da divisão vão
 * na última, para a soma fechar com a nota.
 */
export function dividirEmParcelas(
  total: number,
  quantas: number,
  primeiroVencimento: string,
  intervalo: IntervaloDasParcelas = 'mensal',
): Array<{ vencimento: string; valor: string }> {
  if (quantas <= 0 || !(total > 0) || !primeiroVencimento) return [];
  const centavos = Math.round(total * 100);
  const cada = Math.floor(centavos / quantas);
  return Array.from({ length: quantas }, (_, i) => ({
    vencimento:
      intervalo === 'mensal'
        ? somarMeses(primeiroVencimento, i)
        : somarDias(primeiroVencimento, i * Number(intervalo)),
    valor: ((i === quantas - 1 ? centavos - cada * (quantas - 1) : cada) / 100).toFixed(2),
  }));
}

/** "10,5" ou "10.5" → 10.5; o que não é número vira NaN. */
export function lerQuantidade(texto: string): number {
  const cru = texto.trim();
  // Com vírgula, o ponto é de milhar ("1.250,5"); sem ela, é o decimal.
  const limpo = cru.includes(',') ? cru.replace(/\./g, '').replace(',', '.') : cru;
  return limpo === '' ? NaN : Number(limpo);
}
