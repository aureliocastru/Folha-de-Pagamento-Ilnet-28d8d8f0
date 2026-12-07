import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthController } from './auth.controller';
import { FreioDeLogin, JANELA_DO_FREIO_MS, lugarDoPedido, TETOS } from './freio-de-login';

const pedido = (encaminhado?: string, ip = '10.0.0.1') =>
  ({ headers: encaminhado ? { 'x-forwarded-for': encaminhado } : {}, ip }) as unknown as Request;

const errar = (freio: FreioDeLogin, vezes: number, login = 'ana@exemplo.com', lugar = 'a') => {
  for (let i = 0; i < vezes; i++) freio.tentar(login, lugar);
};

describe('freio de login', () => {
  afterEach(() => jest.useRealTimers());

  it('para o mesmo login no mesmo lugar, e libera passada a janela', () => {
    jest.useFakeTimers();
    const freio = new FreioDeLogin();
    errar(freio, TETOS.loginDoLugar);

    expect(() => freio.tentar('ana@exemplo.com', 'a')).toThrow(/Muitas tentativas/);
    // Maiúscula e espaço não viram outro login.
    expect(() => freio.tentar(' ANA@exemplo.com ', 'a')).toThrow(/Muitas tentativas/);
    // Outra pessoa no mesmo escritório continua entrando.
    expect(() => freio.tentar('bia@exemplo.com', 'a')).not.toThrow();

    jest.advanceTimersByTime(JANELA_DO_FREIO_MS + 1);
    expect(() => freio.tentar('ana@exemplo.com', 'a')).not.toThrow();
  });

  it('trocar de endereço a cada palpite não passa do teto do login', () => {
    const freio = new FreioDeLogin();
    for (let i = 0; i < TETOS.login; i++) freio.tentar('ana@exemplo.com', `lugar-${i}`);

    expect(() => freio.tentar('ana@exemplo.com', 'mais-um')).toThrow(/Muitas tentativas/);
  });

  it('o mesmo lugar não varre todos os logins', () => {
    const freio = new FreioDeLogin();
    for (let i = 0; i < TETOS.lugar; i++) freio.tentar(`pessoa${i}@exemplo.com`, 'a');

    expect(() => freio.tentar('outra@exemplo.com', 'a')).toThrow(/Muitas tentativas/);
  });

  it('acertar a senha zera os erros daquele login', () => {
    const freio = new FreioDeLogin();
    errar(freio, TETOS.loginDoLugar - 1);
    freio.tentar('ana@exemplo.com', 'a');
    freio.acertou('ana@exemplo.com', 'a');

    expect(() => errar(freio, TETOS.loginDoLugar)).not.toThrow();
  });

  it('vale o endereço que o proxy viu, e não o que o navegador escreveu', () => {
    expect(lugarDoPedido(pedido('1.1.1.1, 200.0.0.9, 10.11.0.4'))).toBe('200.0.0.9');
    expect(lugarDoPedido(pedido('200.0.0.9, 10.11.0.4'))).toBe('200.0.0.9');
    expect(lugarDoPedido(pedido(undefined, '127.0.0.1'))).toBe('127.0.0.1');
  });

  it('a rota de entrada freia a senha errada e não conta a falha do banco', async () => {
    const login = jest.fn().mockRejectedValue(new UnauthorizedException('Credenciais inválidas'));
    const rota = new AuthController({ login } as never, new FreioDeLogin());
    const dto = { email: 'ana@exemplo.com', senha: 'errada' };

    for (let i = 0; i < TETOS.loginDoLugar; i++) {
      await expect(rota.login(dto, pedido())).rejects.toThrow(/Credenciais/);
    }
    // Daí em diante a senha nem é conferida.
    await expect(rota.login(dto, pedido())).rejects.toThrow(/Muitas tentativas/);
    expect(login).toHaveBeenCalledTimes(TETOS.loginDoLugar);

    const fora = jest.fn().mockRejectedValue(new Error('banco fora'));
    const outra = new AuthController({ login: fora } as never, new FreioDeLogin());
    for (let i = 0; i < TETOS.loginDoLugar + 3; i++) {
      await expect(outra.login(dto, pedido())).rejects.toThrow(/banco fora/);
    }
  });
});
