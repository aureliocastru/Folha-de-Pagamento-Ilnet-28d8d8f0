import { parseIxcDecimal } from '../ixc/ixc.parse';

export type Linha = Record<string, unknown>;
export type Opcao = 'confianca' | 'temporaria';

/**
 * Os dois botões do contrato no IXC. O campo que leva o id do contrato é
 * diferente em cada um — está assim na coleção oficial (docs/ixc).
 */
export const OPCOES: Record<Opcao, { nome: string; recurso: string; corpo: (id: number) => Linha }> = {
  confianca: {
    nome: 'Desbloqueio de confiança',
    recurso: 'desbloqueio_confianca',
    corpo: (id) => ({ id: String(id) }),
  },
  temporaria: {
    nome: 'Liberar temporariamente',
    recurso: 'cliente_contrato_btn_lib_temp_24722',
    corpo: (id) => ({ get_id: String(id) }),
  },
};

/** `status_internet` do contrato. Só o bloqueado (ou reduzido) tem o que liberar. */
const SITUACOES: Record<string, { nome: string; pode: boolean }> = {
  A: { nome: 'Internet ativa', pode: false },
  CA: { nome: 'Bloqueado por atraso', pode: true },
  CM: { nome: 'Bloqueio manual', pode: true },
  FA: { nome: 'Financeiro em atraso', pode: true },
  AA: { nome: 'Aguardando assinatura', pode: false },
  D: { nome: 'Internet desativada', pode: false },
};
export function situacaoDaInternet(s: unknown): { nome: string; pode: boolean } {
  return SITUACOES[String(s)] ?? { nome: 'Situação desconhecida no IXC', pode: false };
}

const texto = (v: unknown): string => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s === '0' ? '' : s;
};
const digitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '');

/** "AAAA-MM-DD", ou null para a data vazia do IXC ("0000-00-00"). */
export function dia(v: unknown): string | null {
  const s = String(v ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !s.startsWith('0000') ? s : null;
}
const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);

/**
 * Como procurar o que foi digitado. O CPF e o CNPJ ficam no IXC com pontuação
 * ("602.290.533-86"), e só casam escritos assim: os números digitados ganham a
 * máscara, inteiros ou pela metade.
 */
export function comoBuscar(
  digitado: string,
): { campo: 'cnpj_cpf'; valores: string[] } | { campo: 'razao'; palavras: string[] } | null {
  const q = digitado.trim().slice(0, 80);
  const d = digitos(q);
  if (d && !/\p{L}/u.test(q)) {
    if (d.length < 3 || d.length > 14) return null;
    const cpf = mascara(d, [3, 6, 9], ['.', '.', '-']);
    const cnpj = mascara(d, [2, 5, 8, 12], ['.', '.', '/', '-']);
    if (d.length > 11) return { campo: 'cnpj_cpf', valores: [cnpj] };
    if (d.length === 11) return { campo: 'cnpj_cpf', valores: [cpf, cnpj] };
    return { campo: 'cnpj_cpf', valores: [cpf, cnpj] };
  }
  const palavras = q.split(/\s+/).filter(Boolean).slice(0, 6);
  return palavras.join('').length < 3 ? null : { campo: 'razao', palavras };
}
function mascara(d: string, onde: number[], sinais: string[]): string {
  return [...d].map((c, i) => (onde.includes(i) ? sinais[onde.indexOf(i)] : '') + c).join('');
}

/**
 * Onde está a internet: o contrato tem endereço próprio quando
 * `endereco_padrao_cliente` é N; senão vale o do cadastro do cliente.
 */
export function enderecoDoContrato(contrato: Linha, cliente: Linha, cidades: Map<number, string>): string {
  const proprio = contrato.endereco_padrao_cliente === 'N' && !!texto(contrato.endereco);
  const e = proprio ? contrato : cliente;
  const bloco = texto(e.bloco);
  const apto = texto(e.apartamento);
  return (
    [
      [texto(e.endereco), texto(e.numero)].filter(Boolean).join(', '),
      [texto(e.complemento), bloco && `Bloco ${bloco}`, apto && `Apto ${apto}`].filter(Boolean).join(' '),
      texto(e.bairro),
      cidades.get(Number(e.cidade)) ?? '',
    ]
      .filter(Boolean)
      .join(' · ') || 'Endereço não cadastrado no IXC'
  );
}

export interface PagamentoFeito {
  id: number;
  vencimento: string | null;
  pagoEm: string;
  valor: number;
  diasDeAtraso: number;
}

/**
 * Os últimos pagamentos do cliente. O título renegociado também fica como
 * recebido (R), mas sem data de pagamento: ninguém pagou, e ele não conta.
 */
export function ultimosPagamentos(titulos: Linha[], quantos = 3): PagamentoFeito[] {
  return titulos
    .flatMap((t) => {
      const pagoEm = dia(t.pagamento_data);
      if (!pagoEm || !['R', 'P'].includes(String(t.status))) return [];
      const vencimento = dia(t.data_vencimento);
      return [
        {
          id: Number(t.id),
          vencimento,
          pagoEm,
          // `pagamento_valor` é o que o cliente pagou, com juros ou desconto.
          valor:
            parseIxcDecimal(t.pagamento_valor) || parseIxcDecimal(t.valor_recebido) || parseIxcDecimal(t.valor),
          diasDeAtraso: vencimento ? Math.max(0, diasEntre(vencimento, pagoEm)) : 0,
        },
      ];
    })
    .sort((a, b) => b.pagoEm.localeCompare(a.pagoEm) || b.id - a.id)
    .slice(0, quantos);
}

export interface BoletoAPagar {
  id: number;
  contratoId: number | null;
  vencimento: string;
  vencido: boolean;
  diasDeAtraso: number;
  valor: number;
  codigoDeBarras: string | null;
}

/** Os vencidos, do mais antigo ao mais novo; sem vencido, só o próximo a vencer. */
export function boletosAPagar(titulos: Linha[], hoje: string): BoletoAPagar[] {
  const abertos = titulos
    .filter((t) => t.liberado !== 'N')
    .filter((t) => t.status === 'A' || (t.status === 'P' && parseIxcDecimal(t.valor_aberto) > 0))
    .flatMap((t): BoletoAPagar[] => {
      const vencimento = dia(t.data_vencimento);
      if (!vencimento) return [];
      const linha = digitos(t.linha_digitavel);
      return [
        {
          id: Number(t.id),
          contratoId: [t.id_contrato, t.id_contrato_avulso].map(Number).find((n) => n > 0) ?? null,
          vencimento,
          vencido: vencimento < hoje,
          diasDeAtraso: Math.max(0, diasEntre(vencimento, hoje)),
          valor: parseIxcDecimal(t.valor_aberto) || parseIxcDecimal(t.valor),
          // 47 dígitos no boleto de banco, 48 no de convênio. Outra coisa não paga.
          codigoDeBarras: linha.length === 47 || linha.length === 48 ? linha : null,
        },
      ];
    })
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.id - b.id);
  const vencidos = abertos.filter((b) => b.vencido);
  return vencidos.length > 0 ? vencidos : abertos.slice(0, 1);
}

/** O "copia e cola" do `get_pix`: um código EMV, que sempre começa com 000201. */
export function lerPix(resposta: unknown): { codigo: string; valor: number | null } | null {
  const codigo = procurar(resposta, 0);
  if (!codigo) return null;
  const pix = (resposta as { pix?: { dadosPix?: { valor?: { original?: unknown } } } }).pix;
  return { codigo, valor: parseIxcDecimal(pix?.dadosPix?.valor?.original) || null };
}
function procurar(v: unknown, fundo: number): string | null {
  if (typeof v === 'string') return v.startsWith('000201') ? v : null;
  if (!v || typeof v !== 'object' || fundo > 6) return null;
  for (const x of Object.values(v)) {
    const achou = procurar(x, fundo + 1);
    if (achou) return achou;
  }
  return null;
}

/** O texto do IXC sem HTML nem o prefixo que o `IxcClient` põe. */
export function motivoLimpo(v: unknown): string {
  return String(v ?? '')
    .replace(/^IXC \([^)]*\):\s*/, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}
