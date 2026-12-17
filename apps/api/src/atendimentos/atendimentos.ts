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

/** O texto da interação que soluciona — o que o Henrico usou no atendimento 2. */
export const MENSAGEM_DE_SOLUCAO = 'Finalizado para correção';

/** O texto da interação que passa para Em progresso o que tem O.S. aberta. */
export const MENSAGEM_DE_OS_ABERTA = 'Em progresso: O.S. aberta';

/** A O.S. ainda está aberta: nem finalizada (F) nem cancelada (C). */
export function osEstaAberta(os: Record<string, unknown>): boolean {
  const status = String(os.status ?? '').trim().toUpperCase();
  return status !== '' && status !== 'F' && status !== 'C';
}

/**
 * A interação que muda a situação (`su_mensagens`), como a tela do IXC a grava
 * em Ações → Interagir — lida da que foi gravada à mão no
 * atendimento 2 em 17/12/2026: visibilidade "PU" (o "Padrão" da tela) e
 * pendência "0".
 *
 * Editar o próprio atendimento (PUT em `su_ticket`) não serve: o IXC revalida
 * o assunto, e os antigos apontam para assuntos que já não existem ("ID 24
 * não foi encontrado para o campo Assunto"). A interação passa.
 */
export function interacaoQueMuda(
  linha: Record<string, unknown>,
  para: 'S' | 'EP',
  mensagem: string,
): Record<string, unknown> {
  return {
    id_ticket: texto(linha.id),
    id_cliente: texto(linha.id_cliente),
    assunto_ticket: '',
    mensagem_ticket: texto(linha.menssagem),
    titulo: '',
    data: '',
    id_resposta: '',
    mensagem,
    visibilidade_mensagens: 'PU',
    operador: '',
    su_status: para,
    id_evento_status: '',
    existe_pendencia_externa: '0',
    id_su_diagnostico: '',
    ultima_atualizacao: '',
  };
}
