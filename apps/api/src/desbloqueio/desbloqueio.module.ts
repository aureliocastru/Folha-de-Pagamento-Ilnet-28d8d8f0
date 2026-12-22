import { Module } from '@nestjs/common';
import { IxcModule } from '../ixc/ixc.module';
import { DesbloqueioController } from './desbloqueio.controller';
import { DesbloqueioService } from './desbloqueio.service';

/** Desbloqueio da internet do cliente, direto no contrato do IXC. */
@Module({
  imports: [IxcModule],
  controllers: [DesbloqueioController],
  providers: [DesbloqueioService],
})
export class DesbloqueioModule {}
