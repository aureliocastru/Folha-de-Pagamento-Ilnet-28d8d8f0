import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Min } from 'class-validator';
import { SITUACOES_ABERTAS, type SituacaoAberta } from './atendimentos';
import { AtendimentosService, LOTE_MAXIMO } from './atendimentos.service';

class SolucionarDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(LOTE_MAXIMO)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids!: number[];
}

/**
 * Os atendimentos do IXC esquecidos abertos, e o "solucionar" em massa. É o
 * módulo `atendimentos` (`ModulosGuard`); o Visualizador só lista (`RolesGuard`).
 */
@Controller('atendimentos')
export class AtendimentosController {
  constructor(private readonly service: AtendimentosService) {}

  /** `?situacoes=N,P&ate=2026-11-30&os=com|sem` — sem situações, só os Novos. */
  @Get()
  abertos(
    @Query('situacoes') situacoes?: string,
    @Query('ate') ate?: string,
    @Query('os') os?: string,
  ) {
    const pedidas = (situacoes || 'N')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s): s is SituacaoAberta => SITUACOES_ABERTAS.includes(s as SituacaoAberta));
    return this.service.abertos(
      pedidas,
      ate || undefined,
      os === 'com' || os === 'sem' ? os : undefined,
    );
  }

  /** `?ids=1,2,3` — cliente e descrição das linhas que a tela mostra. */
  @Get('detalhes')
  detalhes(@Query('ids') ids?: string) {
    return this.service.detalhes((ids ?? '').split(',').map(Number));
  }

  @Get('amostra')
  amostra() {
    return this.service.amostra();
  }

  @Get(':id/mensagens')
  mensagens(@Param('id', ParseIntPipe) id: number) {
    return this.service.mensagens(id);
  }

  @Post('solucionar')
  @HttpCode(200)
  solucionar(@Body() dto: SolucionarDto) {
    return this.service.mudar(dto.ids, 'S');
  }

  /** O que ainda tem O.S. aberta vai para Em progresso, e não para Solucionado. */
  @Post('em-progresso')
  @HttpCode(200)
  emProgresso(@Body() dto: SolucionarDto) {
    return this.service.mudar(dto.ids, 'EP');
  }
}
