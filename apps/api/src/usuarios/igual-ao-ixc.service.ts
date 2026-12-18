import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { numeroDoIxc } from '../almoxarifado/estoque.mapper';
import type { AppConfig } from '../config/configuration';
import { IxcClient } from '../ixc/ixc.client';
import { colaboradorDoIxc } from '../os/tecnicos';
import { PrismaService } from '../prisma/prisma.service';
import { cifrarSenha, decifrarSenha } from './cifra-de-senha';
import { gerarSenha } from './gerar-senha';
import { ehDoIxc, planejarIgualAoIxc, type LoginDaqui, type UsuarioIxc } from './igual-ao-ixc';
import { VinculoDoLoginService } from './vinculo-do-login.service';

/** O que fica em `users.acesso_novo` até a pessoa ver o aviso. */
export interface AcessoNovoGuardado {
  usuario: string;
  senhaCifrada: string;
  /** Continuam entrando até o aviso ser visto: ninguém fica trancado fora. */
  emailAntigo: string;
  hashAntigo: string;
  em: string;
  por: string;
}

export function lerAcessoNovo(v: unknown): AcessoNovoGuardado | null {
  if (!v || typeof v !== 'object') return null;
  const a = v as Partial<AcessoNovoGuardado>;
  return typeof a.usuario === 'string' &&
    typeof a.senhaCifrada === 'string' &&
    typeof a.emailAntigo === 'string' &&
    typeof a.hashAntigo === 'string'
    ? (a as AcessoNovoGuardado)
    : null;
}

const VALE_MS = 5 * 60_000;
const CUSTO_HASH = 10;

/**
 * O login daqui igual ao do IXC. Do cadastro de usuário do IXC só sai o id, o
 * nome, o login, o colaborador e se está ativo — nada de senha.
 */
@Injectable()
export class IgualAoIxcService {
  private readonly logger = new Logger(IgualAoIxcService.name);
  private guardado: { em: number; usuarios: UsuarioIxc[] } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ixc: IxcClient,
    private readonly vinculos: VinculoDoLoginService,
    private readonly config: ConfigService,
  ) {}

  private segredo(): string {
    return this.config.getOrThrow<AppConfig['jwt']>('jwt').secret;
  }

  private async usuariosDoIxc(recarregar = false): Promise<UsuarioIxc[]> {
    if (!recarregar && this.guardado && Date.now() - this.guardado.em < VALE_MS) {
      return this.guardado.usuarios;
    }
    const linhas = await this.ixc.listAll<Record<string, unknown>>(
      'usuarios',
      { qtype: 'usuarios.id', query: '0', oper: '>', sortname: 'usuarios.id', sortorder: 'asc' },
      { pageSize: 500, maxPages: 5 },
    );
    const usuarios = linhas
      .map((u) => ({
        id: numeroDoIxc(u.id),
        nome: String(u.nome ?? '').trim(),
        login: String(u.email ?? '').trim(),
        ativo: String(u.status ?? 'A').trim().toUpperCase() === 'A',
        funcionario: numeroDoIxc(u.funcionario),
      }))
      .filter((u) => u.id > 0);
    this.guardado = { em: Date.now(), usuarios };
    return usuarios;
  }

  /** Os logins daqui, cada um com o colaborador do IXC que ele é (quando se sabe). */
  private async loginsDaqui(): Promise<LoginDaqui[]> {
    const [logins, vinculos, cadastros] = await Promise.all([
      this.prisma.user.findMany({ select: { id: true, nome: true, email: true, ativo: true } }),
      this.vinculos.todos(),
      this.prisma.funcionario.findMany({
        select: { id: true, nome: true, cpfCnpj: true, ixcId: true, ativo: true },
      }),
    ]);
    const porId = new Map(cadastros.map((c) => [c.id, c]));
    const comIxc = cadastros.filter((c) => c.ixcId);
    return logins.map((l) => {
      const pessoa = porId.get(vinculos.get(l.id)?.id ?? '');
      return { ...l, colaboradorIxc: pessoa ? colaboradorDoIxc(pessoa, comIxc) : null };
    });
  }

  async previa() {
    let ixc: UsuarioIxc[];
    try {
      ixc = await this.usuariosDoIxc(true);
    } catch (e) {
      throw new ServiceUnavailableException(`Não consegui ler os usuários do IXC (${String(e)}).`);
    }
    return planejarIgualAoIxc(await this.loginsDaqui(), ixc);
  }

  /** Troca de uma vez quem tem par certo no IXC; quem não tem, fica. */
  async aplicar(quem: string) {
    const plano = await this.previa();
    const em = new Date().toISOString();
    const linhas = await this.prisma.user.findMany({
      where: { id: { in: plano.trocar.map((t) => t.id) } },
      select: { id: true, email: true, senhaHash: true, acessoNovo: true },
    });
    const porId = new Map(linhas.map((l) => [l.id, l]));

    const dados = await Promise.all(
      plano.trocar.map(async (t) => {
        const antes = porId.get(t.id)!;
        // Já esperando o aviso de antes: a entrada antiga continua sendo a primeira.
        const pendente = lerAcessoNovo(antes.acessoNovo);
        const senha = gerarSenha();
        const acesso: AcessoNovoGuardado = {
          usuario: t.para,
          senhaCifrada: cifrarSenha(senha, this.segredo()),
          emailAntigo: pendente?.emailAntigo ?? antes.email,
          hashAntigo: pendente?.hashAntigo ?? antes.senhaHash,
          em,
          por: quem,
        };
        return {
          id: t.id,
          email: t.para,
          senhaHash: await bcrypt.hash(senha, CUSTO_HASH),
          acessoNovo: acesso as unknown as Prisma.InputJsonValue,
        };
      }),
    );
    // Tudo ou nada: metade trocada e metade não seria pior que nenhuma.
    await this.prisma.$transaction(
      dados.map(({ id, ...data }) => this.prisma.user.update({ where: { id }, data, select: { id: true } })),
    );
    const gravacoes = dados.length;

    this.logger.log(`${quem} igualou ${gravacoes} login(s) ao IXC; ${plano.fora.length} ficaram de fora.`);
    return { trocados: gravacoes, fora: plano.fora, jaIguais: plano.jaIguais.length };
  }

  /** Por login: true = não é usuário do IXC (alerta na tela). Vazio quando o IXC não respondeu. */
  async foraDoIxc(): Promise<Map<string, boolean>> {
    try {
      const ixc = await this.usuariosDoIxc();
      const logins = await this.prisma.user.findMany({ select: { id: true, email: true } });
      return new Map(logins.map((l) => [l.id, !ehDoIxc(l.email, ixc)]));
    } catch (e) {
      this.logger.warn(`Sem os usuários do IXC para o alerta (${String(e)}).`);
      return new Map();
    }
  }

  /** O aviso da própria pessoa: o usuário e a senha novos, enquanto não foi visto. */
  async meu(id: string): Promise<{ usuario: string; senha: string } | null> {
    const linha = await this.prisma.user.findUnique({ where: { id }, select: { acessoNovo: true } });
    const acesso = lerAcessoNovo(linha?.acessoNovo);
    if (!acesso) return null;
    const senha = decifrarSenha(acesso.senhaCifrada, this.segredo());
    return senha ? { usuario: acesso.usuario, senha } : null;
  }

  /** Visto: a cópia da senha e a entrada antiga deixam de existir. */
  async visto(id: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { acessoNovo: Prisma.DbNull } });
  }
}
