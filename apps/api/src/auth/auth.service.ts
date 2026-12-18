import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { lerAcessoNovo } from '../usuarios/igual-ao-ixc.service';
import { comPermissoes, type JwtPayload } from './jwt.strategy';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, senha: string) {
    const digitado = email.toLowerCase().trim();
    const include = { perfil: { select: { id: true, nome: true, permissoes: true } } } as const;
    let user = await this.prisma.user.findUnique({ where: { email: digitado }, include });
    let ok = !!user && (await bcrypt.compare(senha, user.senhaHash));

    // Trocado para o login do IXC e o aviso ainda não visto: a entrada de antes
    // continua valendo, para ninguém ficar trancado fora antes de ver o aviso.
    if (!ok) {
      const antigos = await this.prisma.user.findMany({
        where: { acessoNovo: { path: ['emailAntigo'], equals: digitado } },
        include,
      });
      for (const candidato of antigos) {
        const antigo = lerAcessoNovo(candidato.acessoNovo);
        if (antigo && (await bcrypt.compare(senha, antigo.hashAntigo))) {
          user = candidato;
          ok = true;
          break;
        }
      }
    }
    if (!user || !user.ativo || !ok) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    const { perfil, permissoes } = comPermissoes(user);
    return {
      accessToken: await this.jwt.signAsync(payload),
      usuario: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        role: user.role,
        modulos: user.modulos,
        podePagar: user.podePagar,
        minhaArea: user.minhaArea,
        perfil,
        permissoes,
      },
    };
  }
}
