import { Prisma, UserRole } from '@prisma/client';
import { dadosDoRascunho, juntarRascunho, lerRascunho, type AcessoDeHoje } from './rascunho';
import { UsuariosService } from './usuarios.service';

const hoje: AcessoDeHoje = {
  role: UserRole.RH,
  perfilId: null,
  modulos: [],
  minhaArea: ['pontuacao', 'abastecimento'],
  podePagar: true,
};

describe('o que se marca e ainda não vale', () => {
  it('guarda só o que difere de hoje', () => {
    const r = juntarRascunho(hoje, null, {
      acesso: { role: UserRole.RH, perfilId: 'p1' },
      minhaArea: ['abastecimento', 'pontuacao'],
      podePagar: true,
    });
    expect(r).toEqual({ role: UserRole.RH, perfilId: 'p1' });
  });

  it('voltar atrás tira da lista', () => {
    const marcado = juntarRascunho(hoje, null, {
      acesso: { role: UserRole.ADMIN, perfilId: null },
      podePagar: false,
    });
    const volta = juntarRascunho(hoje, marcado, {
      acesso: { role: UserRole.RH, perfilId: null },
      podePagar: true,
    });
    expect(volta).toBeNull();
  });

  it('campo que o pedido não traz fica como estava marcado', () => {
    const r = juntarRascunho(hoje, { podePagar: false }, { minhaArea: ['os'] });
    expect(r).toEqual({ podePagar: false, minhaArea: ['os'] });
  });

  it('aplicar um perfil criado esvazia a lista de módulos', () => {
    expect(dadosDoRascunho({ role: UserRole.RH, perfilId: 'p1' })).toEqual({
      role: UserRole.RH,
      perfilId: 'p1',
      modulos: [],
    });
    expect(dadosDoRascunho({ podePagar: false })).toEqual({ podePagar: false });
  });

  it('coluna vazia é nada pendente', () => {
    expect(lerRascunho(null)).toBeNull();
    expect(lerRascunho({})).toBeNull();
  });
});

describe('o serviço de usuários', () => {
  const linha = {
    id: 'u1',
    nome: 'Pessoa de Teste',
    ...hoje,
    rascunhoDeAcesso: null as unknown,
  };

  function montar(extra: Record<string, unknown> = {}) {
    const gravado: Array<Record<string, unknown>> = [];
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue(linha),
        findMany: jest.fn().mockResolvedValue([
          { id: 'u1', rascunhoDeAcesso: { role: 'RH', perfilId: 'p1', podePagar: false } },
          { id: 'u2', rascunhoDeAcesso: null },
        ]),
        update: jest.fn().mockImplementation(({ data }) => {
          gravado.push(data);
          return Promise.resolve(linha);
        }),
        count: jest.fn().mockResolvedValue(1),
      },
      perfilDeAcesso: {
        findUnique: jest.fn().mockResolvedValue({ id: 'p1' }),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      ...extra,
    };
    const prisma = {
      ...tx,
      $transaction: jest.fn((f: (t: typeof tx) => unknown) => f(tx)),
    };
    const vinculos = { todos: jest.fn(), doLogin: jest.fn().mockResolvedValue(null) };
    const igualAoIxc = { foraDoIxc: jest.fn().mockResolvedValue(new Map()) };
    const service = new UsuariosService(prisma as never, vinculos as never, igualAoIxc as never);
    return { service, gravado, tx };
  }

  it('trocar o perfil de alguém não muda nada até aplicar', async () => {
    const { service, gravado } = montar();
    await service.atualizar('u1', { perfilId: 'p1', podePagar: false }, 'outro');
    expect(gravado[0]).not.toHaveProperty('podePagar', false);
    expect(gravado[0].role).toBeUndefined();
    expect(gravado[0].perfilId).toBeUndefined();
    expect(gravado[0].rascunhoDeAcesso).toEqual({
      role: 'RH',
      perfilId: 'p1',
      podePagar: false,
    });
  });

  it('desligar o acesso vale na hora', async () => {
    const { service, gravado } = montar();
    await service.atualizar('u1', { ativo: false }, 'outro');
    expect(gravado[0].ativo).toBe(false);
    expect(gravado[0].rascunhoDeAcesso).toBe(Prisma.DbNull);
  });

  it('aplicar grava o que estava marcado e limpa a marca', async () => {
    const { service, gravado } = montar();
    await expect(service.aplicarAcessos('Teste')).resolves.toEqual({ perfis: 0, pessoas: 1 });
    expect(gravado).toEqual([
      {
        role: 'RH',
        perfilId: 'p1',
        modulos: [],
        podePagar: false,
        rascunhoDeAcesso: Prisma.DbNull,
      },
    ]);
  });

  it('não aplica o que deixaria o sistema sem administrador', async () => {
    const { service, tx } = montar();
    tx.user.count.mockResolvedValue(0);
    await expect(service.aplicarAcessos('Teste')).rejects.toThrow('sem administrador');
  });
});
