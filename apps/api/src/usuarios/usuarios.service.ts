import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { lerPermissoes } from '../auth/permissoes';
import { PrismaService } from '../prisma/prisma.service';
import { gerarSenha } from './gerar-senha';
import { dadosDoRascunho, juntarRascunho, lerRascunho } from './rascunho';
import {
  AtualizarPerfilDto,
  CriarPerfilDto,
} from './dto/perfil.dto';
import { AtualizarUsuarioDto, CriarUsuarioDto } from './dto/usuario.dto';
import { type ColaboradorDoLogin, VinculoDoLoginService } from './vinculo-do-login.service';
import { IgualAoIxcService } from './igual-ao-ixc.service';

/** Nunca devolva o hash da senha na lista. */
const CAMPOS = {
  id: true,
  nome: true,
  email: true,
  role: true,
  modulos: true,
  ativo: true,
  perfil: { select: { id: true, nome: true } },
  minhaArea: true,
  podePagar: true,
  rascunhoDeAcesso: true,
  acessoNovo: true,
  createdAt: true,
  updatedAt: true,
} as const;

type LinhaDoUsuario = Prisma.UserGetPayload<{ select: typeof CAMPOS }>;

/**
 * O login como a tela o recebe: com o colaborador que ele é — ligado à mão ou
 * achado pelo nome.
 */
function paraTela(
  linha: LinhaDoUsuario,
  colaborador: ColaboradorDoLogin | null = null,
  foraDoIxc: boolean | null = null,
) {
  const { rascunhoDeAcesso, acessoNovo, ...resto } = linha;
  return {
    ...resto,
    rascunho: lerRascunho(rascunhoDeAcesso),
    colaborador,
    // Não é usuário do IXC: a tela marca com alerta. Null = o IXC não respondeu.
    foraDoIxc,
    // Trocado para o do IXC e a pessoa ainda não viu o aviso. A senha não sai daqui.
    avisoPendente: !!acessoNovo,
  };
}

const CUSTO_HASH = 10;

@Injectable()
export class UsuariosService {
  private readonly logger = new Logger(UsuariosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vinculos: VinculoDoLoginService,
    private readonly igualAoIxc: IgualAoIxcService,
  ) {}

  /**
   * Só o hash, que confere a entrada e não se desfaz: ninguém, nem o
   * administrador, lê a senha de outra pessoa (07/12/2026).
   */
  private async gravacaoDaSenha(senha: string) {
    return { senhaHash: await bcrypt.hash(senha, CUSTO_HASH) };
  }

  async listar() {
    const [linhas, vinculos, foraDoIxc] = await Promise.all([
      this.prisma.user.findMany({
        select: CAMPOS,
        orderBy: [{ ativo: 'desc' }, { nome: 'asc' }],
      }),
      this.vinculos.todos(),
      this.igualAoIxc.foraDoIxc(),
    ]);
    return linhas.map((l) => paraTela(l, vinculos.get(l.id), foraDoIxc.get(l.id) ?? null));
  }

  /** Os colaboradores ativos da casa, para escolher de quem é um login. */
  colaboradores() {
    return this.prisma.funcionario.findMany({
      where: { ativo: true, isentoIcms: true },
      select: { id: true, nome: true, apelido: true },
      orderBy: { nome: 'asc' },
    });
  }

  /** Com o colaborador que ele passou a ser, depois de gravar. */
  private async comVinculo(linha: LinhaDoUsuario) {
    return paraTela(linha, await this.vinculos.doLogin(linha.id));
  }

  /**
   * O colaborador pedido existe, ainda é da casa, e não entra por outro login.
   *
   * Uma pessoa, um login. O banco só garante isso para o vínculo feito à mão
   * (a coluna é única); o achado pelo nome se confere aqui — sem isso, criar
   * "Tadeu Fonseca" para quem já entra como "Tadeu" daria duas senhas à mesma
   * pessoa, e a tela do colaborador deixaria de saber qual das duas é ela.
   */
  private async assertColaborador(funcionarioId: string | null | undefined, loginId?: string) {
    if (!funcionarioId) return;
    const existe = await this.prisma.funcionario.findFirst({
      where: { id: funcionarioId, ativo: true, isentoIcms: true },
      select: { id: true },
    });
    if (!existe) {
      throw new BadRequestException('Esse colaborador não está entre os funcionários ativos.');
    }
    for (const [outroId, colaborador] of await this.vinculos.todos()) {
      if (outroId === loginId || colaborador.id !== funcionarioId) continue;
      const dono = await this.prisma.user.findUnique({
        where: { id: outroId },
        select: { nome: true, email: true },
      });
      throw new ConflictException(
        `${colaborador.nomeCompleto} já entra no sistema pelo login de ${dono?.nome} (${dono?.email}). ` +
          'Uma pessoa, um login: use aquele.',
      );
    }
  }

  async criar(dto: CriarUsuarioDto) {
    const acesso = await this.acessoPedido(dto.role, dto.perfilId);
    await this.assertColaborador(dto.funcionarioId);
    try {
      const criado = await this.prisma.user.create({
        data: {
          nome: dto.nome.trim(),
          email: dto.email,
          ...(await this.gravacaoDaSenha(dto.senha)),
          role: acesso.role ?? UserRole.RH,
          perfilId: acesso.perfilId ?? null,
          // Vazio = todos. Ver o comentário da coluna no schema.
          modulos: acesso.perfilId ? [] : (dto.modulos ?? []),
          funcionarioId: dto.funcionarioId ?? null,
          // Pagar contas é à parte do módulo: só quem for marcado.
          podePagar: dto.podePagar ?? false,
          // Sem pedido, o mesmo padrão do banco: a pontuação e o abastecimento.
          ...(dto.minhaArea ? { minhaArea: dto.minhaArea } : {}),
        },
        select: CAMPOS,
      });
      return this.comVinculo(criado);
    } catch (err) {
      throw await this.traduzirErro(err, dto.funcionarioId);
    }
  }

  /**
   * Nome, e-mail, senha, colaborador e entrar ou não entrar valem na hora. O
   * que a pessoa **pode fazer** — perfil, módulos, o que é dela e pagar contas
   * — fica marcado e só vale no Aplicar (`aplicarAcessos`).
   */
  async atualizar(id: string, dto: AtualizarUsuarioDto, usuarioLogadoId: string) {
    const hoje = await this.prisma.user.findUnique({
      where: { id },
      select: {
        role: true,
        perfilId: true,
        modulos: true,
        minhaArea: true,
        podePagar: true,
        rascunhoDeAcesso: true,
      },
    });
    if (!hoje) throw new NotFoundException('Usuário não encontrado');
    const acesso = await this.acessoPedido(dto.role, dto.perfilId);

    // Ninguém tira o próprio acesso sem querer — e o app não pode ficar sem
    // nenhum administrador ativo. Pôr um perfil criado é deixar de ser ADMIN.
    if (id === usuarioLogadoId) {
      if (dto.ativo === false) {
        throw new BadRequestException('Você não pode desativar o próprio login');
      }
      if (acesso.role && acesso.role !== UserRole.ADMIN) {
        throw new BadRequestException('Você não pode rebaixar o próprio perfil');
      }
    }
    if (dto.ativo === false || (acesso.role && acesso.role !== UserRole.ADMIN)) {
      await this.assertNaoDeixaSemAdmin(id);
    }
    await this.assertColaborador(dto.funcionarioId, id);

    const rascunho = juntarRascunho(hoje, lerRascunho(hoje.rascunhoDeAcesso), {
      // `perfilId: null` sozinho é tirar o perfil criado, mantendo o papel.
      acesso:
        acesso.perfilId !== undefined
          ? { role: acesso.role ?? hoje.role, perfilId: acesso.perfilId }
          : undefined,
      modulos: dto.modulos,
      minhaArea: dto.minhaArea,
      podePagar: dto.podePagar,
    });

    try {
      const atualizado = await this.prisma.user.update({
        where: { id },
        data: {
          nome: dto.nome?.trim(),
          email: dto.email,
          ativo: dto.ativo,
          funcionarioId: dto.funcionarioId,
          rascunhoDeAcesso: rascunho ? { ...rascunho } : Prisma.DbNull,
          ...(dto.senha ? await this.gravacaoDaSenha(dto.senha) : {}),
        },
        select: CAMPOS,
      });
      return this.comVinculo(atualizado);
    } catch (err) {
      throw await this.traduzirErro(err, dto.funcionarioId);
    }
  }

  /**
   * Faz valer tudo o que está marcado, perfis e pessoas, de uma vez só: ou
   * entra tudo, ou não entra nada.
   */
  async aplicarAcessos(quem: string): Promise<{ perfis: number; pessoas: number }> {
    const feito = await this.prisma.$transaction(async (tx) => {
      const perfis = (
        await tx.perfilDeAcesso.findMany({ select: { id: true, permissoesNovas: true } })
      ).filter((p) => p.permissoesNovas);
      for (const p of perfis) {
        await tx.perfilDeAcesso.update({
          where: { id: p.id },
          data: {
            permissoes: lerPermissoes(p.permissoesNovas),
            permissoesNovas: Prisma.DbNull,
          },
        });
      }

      let pessoas = 0;
      for (const u of await tx.user.findMany({
        select: { id: true, rascunhoDeAcesso: true },
      })) {
        const rascunho = lerRascunho(u.rascunhoDeAcesso);
        if (!rascunho) continue;
        await tx.user.update({
          where: { id: u.id },
          data: { ...dadosDoRascunho(rascunho), rascunhoDeAcesso: Prisma.DbNull },
        });
        pessoas += 1;
      }

      // Conferido no fim, com tudo aplicado: entre marcar e aplicar o outro
      // administrador pode ter sido desligado.
      const admins = await tx.user.count({ where: { role: UserRole.ADMIN, ativo: true } });
      if (admins === 0) {
        throw new BadRequestException(
          'Assim o sistema ficaria sem administrador ativo. Nada foi aplicado.',
        );
      }
      return { perfis: perfis.length, pessoas };
    });
    this.logger.log(
      `${quem} aplicou mudanças de acesso: ${feito.perfis} perfil(is), ${feito.pessoas} pessoa(s).`,
    );
    return feito;
  }

  /** Joga fora o que está marcado e ainda não vale. */
  async descartarAcessos(): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.user.updateMany({ data: { rascunhoDeAcesso: Prisma.DbNull } }),
      this.prisma.perfilDeAcesso.updateMany({ data: { permissoesNovas: Prisma.DbNull } }),
    ]);
  }

  /**
   * O que um pedido diz sobre o acesso: o perfil fixo, ou o criado.
   *
   * Perfil criado leva o login a RH — a base que escreve —, e é o perfil que
   * restringe módulo por módulo. Perfil fixo tira o criado. `undefined` nos
   * dois é "não mexeu no acesso".
   */
  private async acessoPedido(
    role: UserRole | undefined,
    perfilId: string | null | undefined,
  ): Promise<{ role?: UserRole; perfilId?: string | null }> {
    if (perfilId) {
      const perfil = await this.prisma.perfilDeAcesso.findUnique({
        where: { id: perfilId },
        select: { id: true },
      });
      if (!perfil) throw new BadRequestException('Esse perfil não existe mais.');
      return { role: UserRole.RH, perfilId };
    }
    if (role) return { role, perfilId: null };
    if (perfilId === null) return { perfilId: null };
    return {};
  }

  async remover(id: string, usuarioLogadoId: string) {
    await this.assertExiste(id);
    if (id === usuarioLogadoId) {
      throw new BadRequestException('Você não pode excluir o próprio login');
    }
    await this.assertNaoDeixaSemAdmin(id);
    await this.prisma.user.delete({ where: { id } });
  }

  /** Troca da própria senha: exige a atual, então ninguém troca por você. */
  async trocarSenha(id: string, senhaAtual: string, novaSenha: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Usuário não encontrado');

    const confere = await bcrypt.compare(senhaAtual, user.senhaHash);
    if (!confere) throw new BadRequestException('A senha atual não confere');
    if (await bcrypt.compare(novaSenha, user.senhaHash)) {
      throw new BadRequestException('A nova senha precisa ser diferente da atual');
    }

    await this.prisma.user.update({
      where: { id },
      data: await this.gravacaoDaSenha(novaSenha),
    });
    return { ok: true };
  }

  /** Uma senha nova, gerada aqui, gravada e devolvida para ser passada à pessoa. */
  async gerarSenhaNova(id: string, quemGerou: string): Promise<{ senha: string }> {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { nome: true } });
    if (!user) throw new NotFoundException('Usuário não encontrado');
    const senha = gerarSenha();
    await this.prisma.user.update({ where: { id }, data: await this.gravacaoDaSenha(senha) });
    this.logger.log(`${quemGerou} gerou uma senha nova para ${user.nome}.`);
    return { senha };
  }

  // --- Perfis de acesso ---

  async listarPerfis() {
    const perfis = await this.prisma.perfilDeAcesso.findMany({
      orderBy: { nome: 'asc' },
      include: { _count: { select: { usuarios: true } } },
    });
    return perfis.map(({ _count, permissoes, permissoesNovas, ...p }) => ({
      ...p,
      permissoes: lerPermissoes(permissoes),
      permissoesNovas: permissoesNovas ? lerPermissoes(permissoesNovas) : null,
      usuarios: _count.usuarios,
    }));
  }

  async criarPerfil(dto: CriarPerfilDto) {
    try {
      return await this.prisma.perfilDeAcesso.create({
        data: {
          nome: dto.nome.trim(),
          descricao: dto.descricao?.trim() || null,
          permissoes: lerPermissoes(dto.permissoes),
        },
      });
    } catch (err) {
      throw this.traduzirErroDoPerfil(err);
    }
  }

  /**
   * Nome e descrição valem na hora. As permissões de um perfil que alguém usa
   * ficam marcadas até o Aplicar; sem ninguém nele, não há o que esperar.
   */
  async atualizarPerfil(id: string, dto: AtualizarPerfilDto) {
    const existe = await this.prisma.perfilDeAcesso.findUnique({
      where: { id },
      select: { permissoes: true, _count: { select: { usuarios: true } } },
    });
    if (!existe) throw new NotFoundException('Perfil não encontrado');

    const acesso: Prisma.PerfilDeAcessoUpdateInput = {};
    if (dto.permissoes) {
      const novas = lerPermissoes(dto.permissoes);
      const hoje = lerPermissoes(existe.permissoes);
      if (existe._count.usuarios === 0) {
        acesso.permissoes = novas;
        acesso.permissoesNovas = Prisma.DbNull;
      } else {
        const iguais = Object.entries(novas).every(
          ([modulo, nivel]) => hoje[modulo as keyof typeof hoje] === nivel,
        );
        acesso.permissoesNovas = iguais ? Prisma.DbNull : novas;
      }
    }

    try {
      return await this.prisma.perfilDeAcesso.update({
        where: { id },
        data: {
          nome: dto.nome?.trim(),
          descricao: dto.descricao === undefined ? undefined : dto.descricao?.trim() || null,
          ...acesso,
        },
      });
    } catch (err) {
      throw this.traduzirErroDoPerfil(err);
    }
  }

  /** Perfil em uso não se apaga: os logins dele ficariam sem saber o que abrem. */
  async removerPerfil(id: string) {
    const logins = await this.prisma.user.findMany({
      select: { perfilId: true, rascunhoDeAcesso: true },
    });
    // Quem usa hoje e quem está marcado para usar no próximo Aplicar.
    const usando = logins.filter(
      (u) => u.perfilId === id || lerRascunho(u.rascunhoDeAcesso)?.perfilId === id,
    ).length;
    if (usando > 0) {
      throw new BadRequestException(
        `${usando} login(s) usam este perfil. Troque o perfil deles e aplique antes de apagar.`,
      );
    }
    await this.prisma.perfilDeAcesso.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('Perfil não encontrado');
    });
  }

  /** O último administrador ativo não pode ser desligado nem rebaixado. */
  private async assertNaoDeixaSemAdmin(idAlvo: string) {
    const outros = await this.prisma.user.count({
      where: { role: UserRole.ADMIN, ativo: true, id: { not: idAlvo } },
    });
    if (outros === 0) {
      throw new BadRequestException(
        'Este é o único administrador ativo — promova outra pessoa antes.',
      );
    }
  }

  private async assertExiste(id: string) {
    const existe = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException('Usuário não encontrado');
  }

  private async traduzirErro(err: unknown, funcionarioId?: string | null): Promise<Error> {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      // Duas colunas únicas: o e-mail e o colaborador. O alvo diz qual foi.
      const alvo = JSON.stringify(err.meta?.target ?? '');
      if (funcionarioId && alvo.includes('funcionario')) {
        const dono = await this.prisma.user.findUnique({
          where: { funcionarioId },
          select: { nome: true, email: true },
        });
        return new ConflictException(
          dono
            ? `Esse colaborador já é o login de ${dono.nome} (${dono.email}). Uma pessoa, um login: ` +
                'use aquele, ou tire o vínculo dele antes.'
            : 'Esse colaborador já está ligado a outro login.',
        );
      }
      return new ConflictException('Já existe um login com esse usuário');
    }
    return err as Error;
  }

  private traduzirErroDoPerfil(err: unknown): Error {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return new ConflictException('Já existe um perfil com esse nome');
    }
    return err as Error;
  }
}
