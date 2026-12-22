import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Min } from 'class-validator';
import type { Request } from 'express';
import type { Opcao } from './desbloqueio';
import { DesbloqueioService } from './desbloqueio.service';

class DesbloquearDto {
  @IsIn(['confianca', 'temporaria'])
  opcao!: Opcao;

  /** Quem pediu conferiu que o bloqueio manual não é pausa. */
  @IsOptional()
  @IsBoolean()
  ciente?: boolean;
}

class PixDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tituloId!: number;
}

function quem(req: Request): string {
  const u = req.user as { nome?: string; email?: string } | undefined;
  return u?.nome || u?.email || 'sem nome';
}

/**
 * O desbloqueio da internet pelo endereço do contrato. É o módulo
 * `desbloqueio` (`ModulosGuard`); o Visualizador só consulta (`RolesGuard`).
 */
@Controller('desbloqueio')
export class DesbloqueioController {
  constructor(private readonly service: DesbloqueioService) {}

  /** `?q=` — nome, CPF ou CNPJ, com ou sem pontuação. */
  @Get('clientes')
  buscar(@Query('q') q?: string) {
    return this.service.buscar(q ?? '');
  }

  @Get('clientes/:id')
  cliente(@Param('id', ParseIntPipe) id: number) {
    return this.service.cliente(id);
  }

  @Post('clientes/:id/pix')
  @HttpCode(200)
  pix(@Param('id', ParseIntPipe) id: number, @Body() dto: PixDto, @Req() req: Request) {
    return this.service.pix(id, dto.tituloId, quem(req));
  }

  @Post('clientes/:id/contratos/:contratoId')
  @HttpCode(200)
  desbloquear(
    @Param('id', ParseIntPipe) id: number,
    @Param('contratoId', ParseIntPipe) contratoId: number,
    @Body() dto: DesbloquearDto,
    @Req() req: Request,
  ) {
    return this.service.desbloquear(id, contratoId, dto, quem(req));
  }
}
