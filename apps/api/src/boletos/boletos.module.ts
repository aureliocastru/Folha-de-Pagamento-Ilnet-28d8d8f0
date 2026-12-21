import { Module } from '@nestjs/common';
import { FinanceiroModule } from '../financeiro/financeiro.module';
import { IxcModule } from '../ixc/ixc.module';
import { BoletosController } from './boletos.controller';
import { BoletosService } from './boletos.service';

/**
 * Gerar boleto avulso em Receitas Diversas e dar baixa nele, no IXC.
 *
 * O financeiro entra pela configuração que diz em que tabela moram as contas
 * (caixas e bancos) onde o dinheiro da baixa cai.
 */
@Module({
  imports: [IxcModule, FinanceiroModule],
  controllers: [BoletosController],
  providers: [BoletosService],
})
export class BoletosModule {}
