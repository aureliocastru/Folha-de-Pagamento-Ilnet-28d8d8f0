import { Module } from '@nestjs/common';
import { IxcModule } from '../ixc/ixc.module';
import { OsModule } from '../os/os.module';
import { AtendimentosController } from './atendimentos.controller';
import { AtendimentosService } from './atendimentos.service';

/**
 * Atendimentos do IXC (`su_ticket`): os que ficaram abertos e o solucionar em
 * massa. Os nomes dos assuntos vêm das OS (`OsDoIxcService`) — é a mesma tabela.
 */
@Module({
  imports: [IxcModule, OsModule],
  controllers: [AtendimentosController],
  providers: [AtendimentosService],
})
export class AtendimentosModule {}
