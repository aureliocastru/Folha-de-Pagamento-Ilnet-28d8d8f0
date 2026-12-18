import { ehDoIxc, planejarIgualAoIxc, type LoginDaqui, type UsuarioIxc } from './igual-ao-ixc';
import { cifrarSenha, decifrarSenha } from './cifra-de-senha';

const login = (p: Partial<LoginDaqui> & { id: string }): LoginDaqui => ({
  nome: 'Fulano de Tal',
  email: `${p.id}@x.com`,
  ativo: true,
  colaboradorIxc: null,
  ...p,
});
const ixc = (p: Partial<UsuarioIxc> & { id: number; login: string }): UsuarioIxc => ({
  nome: 'Alguém',
  ativo: true,
  funcionario: 0,
  ...p,
});

describe('planejarIgualAoIxc', () => {
  it('troca pelo colaborador ligado ao usuário do IXC', () => {
    const plano = planejarIgualAoIxc(
      [login({ id: 'a', nome: 'Ana', email: 'ana@empresa.com', colaboradorIxc: 7 })],
      [ixc({ id: 1, login: 'Ana.Souza', funcionario: 7 })],
    );
    expect(plano.trocar).toEqual([{ id: 'a', nome: 'Ana', de: 'ana@empresa.com', para: 'ana.souza' }]);
    expect(plano.fora).toEqual([]);
  });

  it('sem colaborador, acha pelo nome completo, sem acento', () => {
    const plano = planejarIgualAoIxc(
      [login({ id: 'a', nome: 'José Antônio' })],
      [ixc({ id: 1, login: 'jose', nome: 'jose antonio' })],
    );
    expect(plano.trocar.map((t) => t.para)).toEqual(['jose']);
  });

  it('nome sozinho não basta', () => {
    const plano = planejarIgualAoIxc([login({ id: 'a', nome: 'Tadeu' })], [ixc({ id: 1, login: 'tadeu', nome: 'Tadeu' })]);
    expect(plano.trocar).toEqual([]);
    expect(plano.fora[0].motivo).toMatch(/Não achei/);
  });

  it('quem já entra como no IXC não muda', () => {
    const plano = planejarIgualAoIxc([login({ id: 'a', email: 'Ana' })], [ixc({ id: 1, login: 'ana' })]);
    expect(plano.jaIguais.map((j) => j.id)).toEqual(['a']);
    expect(plano.trocar).toEqual([]);
  });

  it('dois logins para o mesmo usuário do IXC: nenhum troca', () => {
    const plano = planejarIgualAoIxc(
      [login({ id: 'a', colaboradorIxc: 7 }), login({ id: 'b', colaboradorIxc: 7 })],
      [ixc({ id: 1, login: 'ana', funcionario: 7 })],
    );
    expect(plano.trocar).toEqual([]);
    expect(plano.fora).toHaveLength(2);
  });

  it('dois usuários do IXC para a mesma pessoa: fica de fora', () => {
    const plano = planejarIgualAoIxc(
      [login({ id: 'a', colaboradorIxc: 7 })],
      [ixc({ id: 1, login: 'ana', funcionario: 7 }), ixc({ id: 2, login: 'ana2', funcionario: 7 })],
    );
    expect(plano.fora[0].motivo).toMatch(/Mais de um/);
  });

  it('não toma o usuário de um login que fica', () => {
    const plano = planejarIgualAoIxc(
      [login({ id: 'a', colaboradorIxc: 7 }), login({ id: 'b', email: 'ana', ativo: false })],
      [ixc({ id: 1, login: 'ana', funcionario: 7 })],
    );
    expect(plano.trocar).toEqual([]);
    expect(plano.fora[0].motivo).toMatch(/Já existe/);
  });

  it('usuário do IXC desativado não conta', () => {
    const plano = planejarIgualAoIxc(
      [login({ id: 'a', colaboradorIxc: 7 })],
      [ixc({ id: 1, login: 'ana', funcionario: 7, ativo: false })],
    );
    expect(plano.trocar).toEqual([]);
  });

  it('login desligado não entra na troca', () => {
    const plano = planejarIgualAoIxc(
      [login({ id: 'a', colaboradorIxc: 7, ativo: false })],
      [ixc({ id: 1, login: 'ana', funcionario: 7 })],
    );
    expect(plano).toEqual({ trocar: [], jaIguais: [], fora: [] });
  });
});

describe('ehDoIxc', () => {
  it('compara sem maiúscula e sem espaço', () => {
    expect(ehDoIxc(' Ana ', [ixc({ id: 1, login: 'ana' })])).toBe(true);
    expect(ehDoIxc('ana', [ixc({ id: 1, login: 'ana', ativo: false })])).toBe(false);
  });
});

describe('cifra da senha', () => {
  it('volta igual com o mesmo segredo e não volta com outro', () => {
    const c = cifrarSenha('Abc23xyz', 'segredo');
    expect(decifrarSenha(c, 'segredo')).toBe('Abc23xyz');
    expect(decifrarSenha(c, 'outro')).toBeNull();
  });
});
