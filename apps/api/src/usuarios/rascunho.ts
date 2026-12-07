import { UserRole } from '@prisma/client';

/**
 * O que se marcou para um login e ainda não vale.
 *
 * Mudar o que alguém pode fazer é em dois tempos (07/12/2026): marca-se pessoa
 * por pessoa e perfil por perfil, e só o botão Aplicar faz valer. Aqui fica
 * apenas o que difere de hoje; voltar atrás tira da lista.
 */
export interface RascunhoDeAcesso {
  /** Anda junto com `perfilId`: os dois são o "perfil" que se escolhe na tela. */
  role?: UserRole;
  perfilId?: string | null;
  modulos?: string[];
  minhaArea?: string[];
  podePagar?: boolean;
}

/** O que vale hoje para o login. */
export interface AcessoDeHoje {
  role: UserRole;
  perfilId: string | null;
  modulos: string[] | null;
  minhaArea: string[] | null;
  podePagar: boolean;
}

/** O rascunho como está no banco. Null = nada pendente. */
export function lerRascunho(json: unknown): RascunhoDeAcesso | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  return Object.keys(json).length > 0 ? (json as RascunhoDeAcesso) : null;
}

function mesmaLista(a: string[], b: string[] | null): boolean {
  const outra = b ?? [];
  return a.length === outra.length && a.every((x) => outra.includes(x));
}

/**
 * O rascunho depois de um pedido da tela. Campo que o pedido não traz fica como
 * estava; campo igual ao de hoje sai. Null = nada a aplicar.
 */
export function juntarRascunho(
  hoje: AcessoDeHoje,
  anterior: RascunhoDeAcesso | null,
  pedido: {
    acesso?: { role: UserRole; perfilId: string | null };
    modulos?: string[];
    minhaArea?: string[];
    podePagar?: boolean;
  },
): RascunhoDeAcesso | null {
  const r: RascunhoDeAcesso = { ...anterior };

  if (pedido.acesso) {
    const { role, perfilId } = pedido.acesso;
    const comoHoje = perfilId
      ? perfilId === hoje.perfilId
      : !hoje.perfilId && role === hoje.role;
    if (comoHoje) {
      delete r.role;
      delete r.perfilId;
    } else {
      r.role = role;
      r.perfilId = perfilId;
    }
  }

  if (pedido.modulos !== undefined) {
    if (mesmaLista(pedido.modulos, hoje.modulos)) delete r.modulos;
    else r.modulos = pedido.modulos;
  }
  if (pedido.minhaArea !== undefined) {
    if (mesmaLista(pedido.minhaArea, hoje.minhaArea)) delete r.minhaArea;
    else r.minhaArea = pedido.minhaArea;
  }
  if (pedido.podePagar !== undefined) {
    if (pedido.podePagar === hoje.podePagar) delete r.podePagar;
    else r.podePagar = pedido.podePagar;
  }

  return Object.keys(r).length > 0 ? r : null;
}

/** O que gravar no login quando o rascunho é aplicado. */
export function dadosDoRascunho(r: RascunhoDeAcesso) {
  return {
    ...(r.role ? { role: r.role, perfilId: r.perfilId ?? null } : {}),
    // Com perfil criado é ele quem manda: a lista de módulos se esvazia.
    ...(r.perfilId ? { modulos: [] } : r.modulos ? { modulos: r.modulos } : {}),
    ...(r.minhaArea ? { minhaArea: r.minhaArea } : {}),
    ...(r.podePagar === undefined ? {} : { podePagar: r.podePagar }),
  };
}
