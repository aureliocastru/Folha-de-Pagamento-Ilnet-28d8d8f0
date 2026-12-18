import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

/** A entrada antiga vale enquanto o aviso do login do IXC não foi visto. */
describe('AuthService.login com acesso novo esperando', () => {
  async function montar() {
    const user = {
      id: 'u1',
      nome: 'Ana',
      email: 'ana.ixc',
      senhaHash: await bcrypt.hash('SenhaNova9', 4),
      ativo: true,
      role: 'RH',
      modulos: [],
      podePagar: false,
      minhaArea: [],
      perfil: null,
      acessoNovo: {
        usuario: 'ana.ixc',
        senhaCifrada: 'x',
        emailAntigo: 'ana@empresa.com',
        hashAntigo: await bcrypt.hash('SenhaVelha1', 4),
      },
    };
    const prisma = {
      user: {
        findUnique: jest.fn(({ where }: { where: { email: string } }) =>
          Promise.resolve(where.email === user.email ? user : null),
        ),
        findMany: jest.fn(({ where }: { where: { acessoNovo: { equals: string } } }) =>
          Promise.resolve(where.acessoNovo.equals === 'ana@empresa.com' ? [user] : []),
        ),
      },
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
    return new AuthService(prisma as never, jwt as never);
  }

  it('entra com o usuário e a senha novos', async () => {
    const auth = await montar();
    await expect(auth.login('ANA.IXC', 'SenhaNova9')).resolves.toMatchObject({ accessToken: 'token' });
  });

  it('entra com os de antes enquanto o aviso não foi visto', async () => {
    const auth = await montar();
    await expect(auth.login('ana@empresa.com', 'SenhaVelha1')).resolves.toMatchObject({
      usuario: { email: 'ana.ixc' },
    });
  });

  it('senha errada continua recusada', async () => {
    const auth = await montar();
    await expect(auth.login('ana@empresa.com', 'errada')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(auth.login('ana.ixc', 'SenhaVelha1')).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
