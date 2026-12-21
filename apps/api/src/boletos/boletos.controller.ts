import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import { Roles } from '../auth/roles.decorator';
import { BoletosService } from './boletos.service';
import { GerarBoletoDto, ReceberBoletoDto } from './dto/boleto.dto';

/**
 * Boletos avulsos em Receitas Diversas, no IXC.
 *
 * Só ADMIN: gera título e dá baixa no financeiro real, e a baixa põe dinheiro
 * numa conta — o mesmo critério da transferência entre contas.
 */
@Controller('boletos')
@Roles(UserRole.ADMIN)
export class BoletosController {
  constructor(private readonly service: BoletosService) {}

  @Get()
  listar() {
    return this.service.listar();
  }

  @Get('contas')
  contas() {
    return this.service.listarContas();
  }

  @Post()
  @HttpCode(201)
  gerar(@Body() dto: GerarBoletoDto) {
    return this.service.gerar(dto);
  }

  @Post(':id/receber')
  @HttpCode(200)
  receber(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReceberBoletoDto,
    @Req() req: Request,
  ) {
    const nome = (req.user as { nome?: string } | undefined)?.nome;
    return this.service.receber(id, dto, nome);
  }
}
