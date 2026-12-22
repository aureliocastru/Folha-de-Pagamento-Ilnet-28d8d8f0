import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Matches, Min } from 'class-validator';
import type { Request, Response } from 'express';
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

class NaoBloquearDto {
  /** "AAAA-MM-DD". */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data inválida.' })
  ate!: string;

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

  @Get('clientes/:id/boletos/:tituloId/pdf')
  async pdf(
    @Param('id', ParseIntPipe) id: number,
    @Param('tituloId', ParseIntPipe) tituloId: number,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { nome, conteudo } = await this.service.pdf(id, tituloId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(conteudo.length),
      'Content-Disposition': `inline; filename="${nome}"`,
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(conteudo);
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

  @Post('clientes/:id/contratos/:contratoId/nao-bloquear')
  @HttpCode(200)
  naoBloquear(
    @Param('id', ParseIntPipe) id: number,
    @Param('contratoId', ParseIntPipe) contratoId: number,
    @Body() dto: NaoBloquearDto,
    @Req() req: Request,
  ) {
    return this.service.naoBloquearAte(id, contratoId, dto, quem(req));
  }
}
