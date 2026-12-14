import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { ReciboDeIndicacao } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import type { Request, Response } from 'express';
import { AssinarDto } from '../assinaturas/dto/assinatura.dto';
import { gerarReciboPdf } from '../assinaturas/recibo.pdf';
import { Public } from '../auth/public.decorator';
import { IndicacoesService } from './indicacoes.service';

class AbrirReciboDto {
  @IsOptional() @IsBoolean() substituir?: boolean;
}

class VendasDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(100) vendas!: number;
}

function usuarioId(req: Request): string | undefined {
  return (req.user as { id?: string } | undefined)?.id;
}

/** Atrás do nginx, quem assinou é o primeiro endereço do X-Forwarded-For. */
function origemDaRequisicao(req: Request): { ip?: string; userAgent?: string } {
  const encaminhado = req.headers['x-forwarded-for'];
  const cabecalho = Array.isArray(encaminhado) ? encaminhado[0] : encaminhado;
  const ip = cabecalho?.split(',')[0].trim() || req.ip;
  return { ip, userAgent: req.headers['user-agent'] };
}

/** O recibo como a janela de quem paga o usa. */
function paraATela(r: ReciboDeIndicacao) {
  return {
    token: r.token,
    expiraEm: r.expiraEm,
    assinadoEm: r.assinadoEm,
    nomeAssinante: r.nomeAssinante,
    nomeRecebedor: r.nomeRecebedor,
    assinaturaPng: r.assinaturaPng,
    modo: r.modo,
    vendas: r.vendas,
    valor: r.valor.toString(),
  };
}

/**
 * O recibo da indicação paga. As rotas `indicacoes/:id/...` são de quem paga
 * (com login); `recibos-indicacao/:token` é de quem indicou, só com o link.
 */
@Controller()
export class IndicacoesController {
  constructor(private readonly service: IndicacoesService) {}

  @Post('indicacoes/:idFnApagar/recibo')
  @HttpCode(201)
  async gerar(
    @Param('idFnApagar', ParseIntPipe) id: number,
    @Body() dto: AbrirReciboDto,
    @Req() req: Request,
  ) {
    return paraATela(await this.service.gerarLink(id, usuarioId(req), dto.substituir));
  }

  @Get('indicacoes/:idFnApagar/recibo')
  async doTitulo(@Param('idFnApagar', ParseIntPipe) id: number) {
    const r = await this.service.doTitulo(id);
    return r && paraATela(r);
  }

  @Put('indicacoes/:idFnApagar/vendas')
  async vendas(@Param('idFnApagar', ParseIntPipe) id: number, @Body() dto: VendasDto) {
    return paraATela(await this.service.mudarVendas(id, dto.vendas));
  }

  @Get('indicacoes/:idFnApagar/recibo.pdf')
  @Header('Content-Type', 'application/pdf')
  async pdf(@Param('idFnApagar', ParseIntPipe) id: number, @Res() res: Response) {
    const r = await this.service.paraRecibo(id);
    const pdf = await gerarReciboPdf({
      id: r.id,
      quemPaga: { nome: r.empresaNome, cnpj: r.empresaCnpj },
      quemRecebe: { nome: r.nomeAssinante ?? r.nomeRecebedor, cpfCnpj: r.cpfAssinante },
      valor: Number(r.valor),
      descricao: r.descricao,
      detalhamento: r.vendas > 1 ? `${r.vendas} clientes indicados` : null,
      dataDiaria: r.data,
      assinadoEm: r.assinadoEm!,
      assinaturaPng: r.assinaturaPng!,
      modo: r.modo,
      ip: r.ip,
      userAgent: r.userAgent,
      indicacao: { comoRecebeu: r.comoRecebeu },
    });
    res.setHeader(
      'Content-Disposition',
      `inline; filename="recibo-indicacao-${r.idFnApagar}.pdf"`,
    );
    res.send(pdf);
  }

  // --- De quem indicou (público, só com o link) ---

  @Public()
  @Get('recibos-indicacao/:token')
  abrir(@Param('token') token: string) {
    return this.service.abrirPorToken(token);
  }

  @Public()
  @Post('recibos-indicacao/:token')
  @HttpCode(200)
  assinar(@Param('token') token: string, @Body() dto: AssinarDto, @Req() req: Request) {
    return this.service.assinar(token, dto, origemDaRequisicao(req));
  }
}
