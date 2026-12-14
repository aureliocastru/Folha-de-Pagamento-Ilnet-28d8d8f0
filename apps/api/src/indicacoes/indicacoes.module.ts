import { Module } from '@nestjs/common';
import { FinanceiroModule } from '../financeiro/financeiro.module';
import { IndicacoesController } from './indicacoes.controller';
import { IndicacoesService } from './indicacoes.service';

/** O recibo assinado da indicação paga, e a venda que ela conta. */
@Module({
  imports: [FinanceiroModule],
  controllers: [IndicacoesController],
  providers: [IndicacoesService],
  exports: [IndicacoesService],
})
export class IndicacoesModule {}
