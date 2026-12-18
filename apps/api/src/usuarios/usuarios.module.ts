import { Module } from '@nestjs/common';
import { IxcModule } from '../ixc/ixc.module';
import { IgualAoIxcService } from './igual-ao-ixc.service';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';
import { VinculoDoLoginService } from './vinculo-do-login.service';

@Module({
  imports: [IxcModule],
  controllers: [UsuariosController],
  providers: [UsuariosService, VinculoDoLoginService, IgualAoIxcService],
  // A tela do colaborador pergunta de quem é o login que entrou.
  exports: [VinculoDoLoginService],
})
export class UsuariosModule {}
