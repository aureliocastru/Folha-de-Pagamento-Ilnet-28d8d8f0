import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';

/**
 * Pagar conta é uma permissão à parte.
 *
 * Quem altera o Contas a Pagar lança, edita e confere; mandar o dinheiro (ou
 * dar a conta por paga) só quem o administrador marcou em Usuários. Vem do
 * banco a cada pedido, então desmarcar vale no clique seguinte.
 */
@Injectable()
export class PodePagarGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const usuario = context.switchToHttp().getRequest<Request>().user as
      | { role?: UserRole; podePagar?: boolean }
      | undefined;
    if (usuario?.role === UserRole.ADMIN || usuario?.podePagar === true) return true;
    throw new ForbiddenException(
      'Seu login não pode pagar contas. Peça a um administrador para liberar em Usuários.',
    );
  }
}
