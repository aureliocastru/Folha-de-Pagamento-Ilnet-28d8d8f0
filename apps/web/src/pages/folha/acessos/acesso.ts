import { MODULOS_DISTRIBUIVEIS as MODULOS } from '../../../lib/modulos';
import type {
  NivelDeAcesso,
  PerfilDeAcesso,
  PerfilUsuario,
  UsuarioAdmin,
} from '../../../lib/types';

/*
 * O acesso de um login cabe num valor só, para o mesmo seletor servir aos dois
 * fixos e aos criados: "ADMIN", "TECNICO" ou "perfil:<id>".
 *
 * "RH" e "VISUALIZADOR" são os de antes dos perfis: quem tem continua com eles
 * até receber um perfil, e ninguém novo entra neles.
 */
const PREFIXO = 'perfil:';

export const valorDoPerfil = (id: string) => `${PREFIXO}${id}`;

type ComAcesso = { role: PerfilUsuario; perfil?: { id: string } | null };

export function valorDoAcesso(u: ComAcesso): string {
  return u.perfil ? valorDoPerfil(u.perfil.id) : u.role;
}

/** O que mandar à API para um valor do seletor. */
export function dadosDoAcesso(valor: string): {
  role?: PerfilUsuario;
  perfilId: string | null;
} {
  return valor.startsWith(PREFIXO)
    ? { perfilId: valor.slice(PREFIXO.length) }
    : { role: valor as PerfilUsuario, perfilId: null };
}

/** Login de antes dos perfis, que ainda não recebeu um. */
export function semPerfil(u: ComAcesso): boolean {
  return !u.perfil && (u.role === 'RH' || u.role === 'VISUALIZADOR');
}

export type Niveis = Record<string, NivelDeAcesso>;

export function todosOsModulos(nivel: NivelDeAcesso): Niveis {
  return Object.fromEntries(MODULOS.map((m) => [m.id, nivel]));
}

/**
 * O que um acesso vê, módulo por módulo — a mesma conta que a API faz.
 *
 * `modulos` só pesa no login sem perfil: ali, lista vazia quer dizer todos os
 * que o papel alcança.
 */
export function niveisDoAcesso(
  valor: string,
  perfis: PerfilDeAcesso[],
  modulos: string[] = [],
): Niveis {
  if (valor.startsWith(PREFIXO)) {
    return perfis.find((p) => valorDoPerfil(p.id) === valor)?.permissoes ?? {};
  }
  if (valor === 'ADMIN') return todosOsModulos('mexer');
  if (valor !== 'RH' && valor !== 'VISUALIZADOR') return {};

  const nivel: NivelDeAcesso = valor === 'VISUALIZADOR' ? 'ver' : 'mexer';
  return Object.fromEntries(
    MODULOS.map((m) => {
      const alcanca = !m.papeis || m.papeis.includes(valor);
      const marcado = modulos.length === 0 || modulos.includes(m.id);
      return [m.id, alcanca && marcado ? nivel : 'nao'];
    }),
  );
}

/** Dez letras e números, sem os que se confundem — o mesmo desenho da do servidor. */
export function senhaAleatoria(): string {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const sorteio = crypto.getRandomValues(new Uint32Array(10));
  return Array.from(sorteio, (n) => letras[n % letras.length]).join('');
}

/** Um colaborador ativo da casa, para ligar a um login. */
export interface ColaboradorParaLigar {
  id: string;
  nome: string;
  apelido: string | null;
}

/** O que é da própria pessoa, dito por inteiro. */
export const ROTULO_DA_AREA: Record<string, string> = {
  pontuacao: 'A própria pontuação',
  abastecimento: 'Abastecimento do veículo no nome',
  pontuar: 'Coordenador: pontua e transfere material',
  os: 'As próprias ordens de serviço',
};

/** Os perfis com as permissões que vão passar a valer. */
export function perfisComoVaoFicar(perfis: PerfilDeAcesso[]): PerfilDeAcesso[] {
  return perfis.map((p) =>
    p.permissoesNovas ? { ...p, permissoes: p.permissoesNovas } : p,
  );
}

/** O login como vai ficar depois do Aplicar. */
export function comoVaiFicar(u: UsuarioAdmin, perfis: PerfilDeAcesso[]): UsuarioAdmin {
  const r = u.rascunho;
  if (!r) return u;
  let perfil = u.perfil;
  if (r.role !== undefined) {
    perfil = r.perfilId
      ? { id: r.perfilId, nome: perfis.find((p) => p.id === r.perfilId)?.nome ?? '' }
      : null;
  }
  return {
    ...u,
    role: r.role ?? u.role,
    perfil,
    modulos: r.perfilId ? [] : r.modulos ?? u.modulos,
    minhaArea: r.minhaArea ?? u.minhaArea,
    podePagar: r.podePagar ?? u.podePagar,
  };
}

/**
 * Consegue pagar contas: o administrador sempre; os outros, só marcados **e**
 * mexendo em Contas a Pagar — a API confere as duas coisas.
 */
export function pagaContas(u: UsuarioAdmin, perfis: PerfilDeAcesso[]): boolean {
  if (u.role === 'ADMIN') return true;
  if (!u.podePagar) return false;
  return niveisDoAcesso(valorDoAcesso(u), perfis, u.modulos)['contas-pagar'] === 'mexer';
}

export function nomeDoAcesso(u: ComAcesso & { perfil?: { nome: string } | null }): string {
  if (u.perfil) return u.perfil.nome;
  if (u.role === 'ADMIN') return 'Administrador';
  if (u.role === 'TECNICO') return 'Técnico de campo';
  return 'Sem perfil';
}

const NOME_DO_NIVEL: Record<NivelDeAcesso, string> = {
  nao: 'não vê',
  ver: 'só vê',
  mexer: 'mexe',
};

/** Um perfil ou uma pessoa, e o que muda para ele no Aplicar. */
export interface Pendencia {
  id: string;
  titulo: string;
  linhas: string[];
}

/**
 * Tudo o que o Aplicar vai mudar, escrito para conferir antes. Inclui quem
 * passa a pagar (ou deixa de pagar) por causa de uma mudança no perfil.
 */
export function pendencias(logins: UsuarioAdmin[], perfis: PerfilDeAcesso[]): Pendencia[] {
  const depoisDosPerfis = perfisComoVaoFicar(perfis);
  const lista: Pendencia[] = [];

  for (const p of perfis) {
    const novas = p.permissoesNovas;
    if (!novas) continue;
    const linhas = MODULOS.filter(
      (m) => (p.permissoes[m.id] ?? 'nao') !== (novas[m.id] ?? 'nao'),
    ).map(
      (m) =>
        `${m.nome}: ${NOME_DO_NIVEL[p.permissoes[m.id] ?? 'nao']} → ${
          NOME_DO_NIVEL[novas[m.id] ?? 'nao']
        }`,
    );
    const quem = nomesDe(
      logins.map((u) => comoVaiFicar(u, perfis)),
      (u) => u.perfil?.id === p.id,
    );
    if (quem.length > 0) linhas.push(`Vale para: ${quem.join(', ')}`);
    lista.push({ id: p.id, titulo: `Perfil ${p.nome}`, linhas });
  }

  for (const u of logins) {
    const depois = comoVaiFicar(u, perfis);
    const linhas: string[] = [];
    if (valorDoAcesso(u) !== valorDoAcesso(depois)) {
      linhas.push(`Perfil: ${nomeDoAcesso(u)} → ${nomeDoAcesso(depois)}`);
    } else if (u.rascunho?.modulos) {
      linhas.push('Muda os módulos que abre');
    }
    const antes = u.minhaArea ?? [];
    const agora = depois.minhaArea ?? [];
    for (const area of agora.filter((a) => !antes.includes(a))) {
      linhas.push(`Passa a ter: ${ROTULO_DA_AREA[area] ?? area}`);
    }
    for (const area of antes.filter((a) => !agora.includes(a))) {
      linhas.push(`Deixa de ter: ${ROTULO_DA_AREA[area] ?? area}`);
    }
    const pagava = pagaContas(u, perfis);
    const paga = pagaContas(depois, depoisDosPerfis);
    if (pagava !== paga) {
      linhas.push(paga ? 'Passa a pagar contas' : 'Deixa de pagar contas');
    } else if (u.rascunho?.podePagar !== undefined) {
      linhas.push(
        u.rascunho.podePagar
          ? 'Marcado para pagar contas (o perfil precisa mexer em Contas a Pagar)'
          : 'Tira a marca de pagar contas',
      );
    }
    if (linhas.length > 0) lista.push({ id: u.id, titulo: u.nome, linhas });
  }

  return lista;
}

/** Os nomes dos logins ativos que passam no teste. */
export function nomesDe(
  logins: UsuarioAdmin[],
  teste: (u: UsuarioAdmin) => boolean,
): string[] {
  return logins.filter((u) => u.ativo && teste(u)).map((u) => u.nome);
}
