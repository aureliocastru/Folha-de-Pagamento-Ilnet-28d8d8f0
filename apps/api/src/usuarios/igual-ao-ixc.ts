/**
 * Login igual ao do IXC (18/12/2026): o usuário de cada login daqui passa a ser
 * o mesmo com que a pessoa entra no IXC (o `email` do cadastro de usuário de
 * lá). A senha do IXC não se lê — o IXC a guarda embaralhada —, então quem
 * troca ganha uma senha nova, mostrada uma vez no aviso da própria pessoa.
 *
 * Quem não tem par certo no IXC fica como está, e a tela marca com alerta.
 * Dúvida (dois logins para o mesmo usuário do IXC, ou dois usuários do IXC
 * para o mesmo login) também fica de fora: um login trocado errado tranca a
 * pessoa do lado de fora.
 */

export interface LoginDaqui {
  id: string;
  nome: string;
  email: string;
  ativo: boolean;
  /** O `ixcId` do colaborador ligado a este login, quando se sabe. */
  colaboradorIxc: number | null;
}

export interface UsuarioIxc {
  id: number;
  nome: string;
  /** O que se digita para entrar no IXC. */
  login: string;
  ativo: boolean;
  /** O colaborador do IXC deste usuário (`usuarios.funcionario`); 0 = nenhum. */
  funcionario: number;
}

export interface Troca {
  id: string;
  nome: string;
  de: string;
  para: string;
}

export interface Fora {
  id: string;
  nome: string;
  email: string;
  motivo: string;
}

export interface PlanoIgualAoIxc {
  trocar: Troca[];
  /** Já entram com o mesmo usuário do IXC: nada a mudar. */
  jaIguais: Array<{ id: string; nome: string; email: string }>;
  fora: Fora[];
}

export function loginComparavel(v: string): string {
  return v.trim().toLowerCase();
}

function nomeComparavel(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** O login daqui é o mesmo de um usuário ativo do IXC? É o que tira o alerta. */
export function ehDoIxc(email: string, ixc: UsuarioIxc[]): boolean {
  const alvo = loginComparavel(email);
  return ixc.some((u) => u.ativo && loginComparavel(u.login) === alvo);
}

export function planejarIgualAoIxc(logins: LoginDaqui[], ixc: UsuarioIxc[]): PlanoIgualAoIxc {
  const ativosIxc = ixc.filter((u) => u.ativo && loginComparavel(u.login).length >= 2);
  const jaIguais: PlanoIgualAoIxc['jaIguais'] = [];
  const fora: Fora[] = [];
  const candidatos: Array<{ login: LoginDaqui; alvo: UsuarioIxc }> = [];

  for (const login of logins) {
    if (!login.ativo) continue;
    if (ehDoIxc(login.email, ativosIxc)) {
      jaIguais.push({ id: login.id, nome: login.nome, email: login.email });
      continue;
    }

    let achados: UsuarioIxc[] = [];
    if (login.colaboradorIxc) {
      achados = ativosIxc.filter((u) => u.funcionario === login.colaboradorIxc);
    }
    if (achados.length === 0) {
      const nome = nomeComparavel(login.nome);
      if (nome.includes(' ')) achados = ativosIxc.filter((u) => nomeComparavel(u.nome) === nome);
    }

    if (achados.length === 1) candidatos.push({ login, alvo: achados[0] });
    else
      fora.push({
        id: login.id,
        nome: login.nome,
        email: login.email,
        motivo:
          achados.length === 0
            ? 'Não achei usuário no IXC para esta pessoa'
            : 'Mais de um usuário no IXC para esta pessoa',
      });
  }

  // O mesmo usuário do IXC disputado por dois logins: nenhum dos dois troca.
  const porAlvo = new Map<number, number>();
  for (const c of candidatos) porAlvo.set(c.alvo.id, (porAlvo.get(c.alvo.id) ?? 0) + 1);

  // O usuário novo não pode ser o de um login que fica onde está.
  const quemTroca = new Set(candidatos.map((c) => c.login.id));
  const ocupados = new Set(
    logins.filter((l) => !quemTroca.has(l.id)).map((l) => loginComparavel(l.email)),
  );

  const trocar: Troca[] = [];
  for (const { login, alvo } of candidatos) {
    const para = loginComparavel(alvo.login);
    if ((porAlvo.get(alvo.id) ?? 0) > 1) {
      fora.push({ ...semMotivo(login), motivo: `Outro login também é o ${alvo.login} do IXC` });
    } else if (ocupados.has(para)) {
      fora.push({ ...semMotivo(login), motivo: `Já existe aqui outro login ${alvo.login}` });
    } else {
      trocar.push({ id: login.id, nome: login.nome, de: login.email, para });
    }
  }

  const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'pt-BR');
  return { trocar: trocar.sort(porNome), jaIguais: jaIguais.sort(porNome), fora: fora.sort(porNome) };
}

function semMotivo(l: LoginDaqui) {
  return { id: l.id, nome: l.nome, email: l.email };
}
