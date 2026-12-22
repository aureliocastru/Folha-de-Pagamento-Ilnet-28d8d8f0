import { lerPermissoes } from '../auth/permissoes';
import { gerarSenha } from './gerar-senha';

/**
 *  - a senha gerada não traz letra que se confunde ao passar por mensagem;
 *  - perfil com módulo desconhecido ou nível estranho não ganha acesso.
 */
describe('senha gerada', () => {
  it('dez caracteres, sem 0, O, 1, l ou I', () => {
    for (let i = 0; i < 50; i++) {
      const s = gerarSenha();
      expect(s).toHaveLength(10);
      expect(s).not.toMatch(/[0O1lI]/);
    }
  });
});

describe('permissões do perfil', () => {
  it('módulo que não veio, ou nível estranho, fica fechado', () => {
    expect(lerPermissoes({ almoxarifado: 'mexer', folha: 'tudo', inventado: 'mexer' })).toEqual({
      folha: 'nao',
      'contas-pagar': 'nao',
      rh: 'nao',
      seguranca: 'nao',
      almoxarifado: 'mexer',
      // Módulo que nasceu depois do perfil (as OS, o patrocínio, o mapa) fica
      // fechado até alguém abrir.
      os: 'nao',
      patrocinio: 'nao',
      mapa: 'nao',
      atendimentos: 'nao',
      desbloqueio: 'nao',
    });
  });
});
