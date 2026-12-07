import type { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { DespesasController } from '../contas-abertas/despesas.controller';
import { PodePagarGuard } from './pode-pagar.guard';

const com = (user: Record<string, unknown> | undefined) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

describe('quem pode pagar', () => {
  const guard = new PodePagarGuard();

  it('o administrador sempre, e os outros só quando marcados', () => {
    expect(guard.canActivate(com({ role: 'ADMIN' }))).toBe(true);
    expect(guard.canActivate(com({ role: 'RH', podePagar: true }))).toBe(true);
    for (const user of [{ role: 'RH', podePagar: false }, { role: 'RH' }, undefined]) {
      expect(() => guard.canActivate(com(user))).toThrow(/não pode pagar/);
    }
  });

  it('as rotas que mandam dinheiro têm a trava', () => {
    const rotas = DespesasController.prototype as unknown as Record<string, object>;
    for (const rota of ['pagar', 'pagarLote']) {
      expect(Reflect.getMetadata(GUARDS_METADATA, rotas[rota])).toContain(PodePagarGuard);
    }
  });
});
