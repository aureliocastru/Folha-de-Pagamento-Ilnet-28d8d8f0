/**
 * Os atendimentos do IXC (`su_ticket`) que ficaram abertos.
 *
 * A equipe deixou, por muito tempo, atendimento resolvido como "Novo". O IXC
 * só muda a situação um por um, na janela do atendimento; daqui se lista o
 * que está aberto e se marca em massa como Solucionado.
 *
 * `su_status` é a situação da janela: N Novo, P Pendente, EP Em progresso,
 * S Solucionado, C Cancelado.
 */

export type SituacaoAberta = 'N' | 'P' | 'EP';

export const SITUACOES_ABERTAS: SituacaoAberta[] = ['N', 'P', 'EP'];

export const NOME_DA_SITUACAO: Record<string, string> = {
  N: 'Novo',
  P: 'Pendente',
  EP: 'Em progresso',
  S: 'Solucionado',
  C: 'Cancelado',
};

export interface AtendimentoAberto {
  id: number;
  protocolo: string;
  /** "AAAA-MM-DD HH:MM:SS", como o IXC grava. */
  abertoEm: string;
  situacao: string;
  titulo: string;
  descricao: string;
  clienteId: number;
  assuntoId: number;
  setorId: number;
  responsavelId: number;
}

function texto(v: unknown): string {
  return v === null || v === undefined ? '' : String(v).trim();
}

function numero(v: unknown): number {
  const n = Number(texto(v));
  return Number.isFinite(n) ? n : 0;
}

export function lerAtendimento(l: Record<string, unknown>): AtendimentoAberto | null {
  const id = numero(l.id);
  if (!(id > 0)) return null;
  return {
    id,
    protocolo: texto(l.protocolo),
    abertoEm: texto(l.data_criacao),
    situacao: texto(l.su_status),
    titulo: texto(l.titulo),
    descricao: texto(l.menssagem).slice(0, 300),
    clienteId: numero(l.id_cliente),
    assuntoId: numero(l.id_assunto),
    setorId: numero(l.id_ticket_setor),
    responsavelId: numero(l.id_responsavel_tecnico),
  };
}

/** "AAAA-MM-DD", e nada mais: a data entra no filtro do IXC. */
export function dataValida(d: string | undefined): d is string {
  return !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
}

/**
 * O corpo do PUT que soluciona: o atendimento como o IXC o devolveu, só com a
 * situação trocada. O PUT do IXC substitui o registro inteiro — mandar só a
 * situação apagaria o resto.
 */
export function corpoSolucionado(linha: Record<string, unknown>): Record<string, unknown> {
  // A leitura devolve campo vazio como null, e a gravação o recusa ("must be
  // of the type string, null given" no atendimento 2, em 17/12/2026).
  const corpo: Record<string, unknown> = {};
  for (const [campo, valor] of Object.entries(linha)) corpo[campo] = valor ?? '';
  return { ...corpo, su_status: 'S' };
}
