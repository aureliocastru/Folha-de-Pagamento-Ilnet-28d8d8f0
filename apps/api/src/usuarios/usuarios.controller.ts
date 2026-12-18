import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import { Roles } from '../auth/roles.decorator';
import { AtualizarPerfilDto, CriarPerfilDto } from './dto/perfil.dto';
import {
  AtualizarUsuarioDto,
  CriarUsuarioDto,
  TrocarSenhaDto,
} from './dto/usuario.dto';
import { IgualAoIxcService } from './igual-ao-ixc.service';
import { UsuariosService } from './usuarios.service';

/** Id de quem está logado (o JwtStrategy põe o usuário na requisição). */
function idDoLogado(req: Request): string {
  return (req.user as { id: string }).id;
}

function nomeDoLogado(req: Request): string {
  return (req.user as { nome?: string }).nome ?? 'Administrador';
}

@Controller('usuarios')
export class UsuariosController {
  constructor(
    private readonly usuarios: UsuariosService,
    private readonly igualAoIxc: IgualAoIxcService,
  ) {}

  /** O aviso do usuário e da senha novos da própria pessoa, enquanto não foi visto. */
  @Roles(UserRole.ADMIN, UserRole.RH, UserRole.VISUALIZADOR, UserRole.TECNICO)
  @Get('eu/acesso-novo')
  async meuAcessoNovo(@Req() req: Request) {
    return { acesso: await this.igualAoIxc.meu(idDoLogado(req)) };
  }

  @Roles(UserRole.ADMIN, UserRole.RH, UserRole.VISUALIZADOR, UserRole.TECNICO)
  @Post('eu/acesso-novo/visto')
  @HttpCode(200)
  async acessoNovoVisto(@Req() req: Request) {
    await this.igualAoIxc.visto(idDoLogado(req));
    return { ok: true };
  }

  /**
   * Trocar a própria senha vale para qualquer perfil.
   *
   * A lista é exaustiva, e não um "todos": um perfil novo que esqueça de entrar
   * aqui nasce sem conseguir trocar a própria senha — foi o que aconteceu com o
   * TECNICO.
   */
  @Roles(
    UserRole.ADMIN,
    UserRole.RH,
    UserRole.VISUALIZADOR,
    UserRole.TECNICO,
  )
  @Post('minha-senha')
  @HttpCode(200)
  trocarSenha(@Req() req: Request, @Body() dto: TrocarSenhaDto) {
    return this.usuarios.trocarSenha(
      idDoLogado(req),
      dto.senhaAtual,
      dto.novaSenha,
    );
  }

  // --- Daqui para baixo, só administrador ---
  @Roles(UserRole.ADMIN)
  @Get()
  listar() {
    return this.usuarios.listar();
  }

  /** Os colaboradores da casa, para ligar a um login. */
  @Roles(UserRole.ADMIN)
  @Get('colaboradores')
  colaboradores() {
    return this.usuarios.colaboradores();
  }

  // --- Login igual ao do IXC ---

  @Roles(UserRole.ADMIN)
  @Get('igual-ao-ixc')
  previaIgualAoIxc() {
    return this.igualAoIxc.previa();
  }

  @Roles(UserRole.ADMIN)
  @Post('igual-ao-ixc')
  @HttpCode(200)
  aplicarIgualAoIxc(@Req() req: Request) {
    return this.igualAoIxc.aplicar(nomeDoLogado(req));
  }

  // --- Perfis de acesso (antes das rotas com `:id`) ---

  @Roles(UserRole.ADMIN)
  @Get('perfis')
  listarPerfis() {
    return this.usuarios.listarPerfis();
  }

  @Roles(UserRole.ADMIN)
  @Post('perfis')
  @HttpCode(201)
  criarPerfil(@Body() dto: CriarPerfilDto) {
    return this.usuarios.criarPerfil(dto);
  }

  @Roles(UserRole.ADMIN)
  @Patch('perfis/:id')
  atualizarPerfil(@Param('id') id: string, @Body() dto: AtualizarPerfilDto) {
    return this.usuarios.atualizarPerfil(id, dto);
  }

  @Roles(UserRole.ADMIN)
  @Delete('perfis/:id')
  @HttpCode(200)
  async removerPerfil(@Param('id') id: string) {
    await this.usuarios.removerPerfil(id);
    return { ok: true };
  }

  // --- O que está marcado e ainda não vale ---

  @Roles(UserRole.ADMIN)
  @Post('acessos/aplicar')
  @HttpCode(200)
  aplicarAcessos(@Req() req: Request) {
    return this.usuarios.aplicarAcessos(nomeDoLogado(req));
  }

  @Roles(UserRole.ADMIN)
  @Post('acessos/descartar')
  @HttpCode(200)
  async descartarAcessos() {
    await this.usuarios.descartarAcessos();
    return { ok: true };
  }

  /** Gera, grava e devolve uma senha nova. */
  @Roles(UserRole.ADMIN)
  @Post(':id/gerar-senha')
  @HttpCode(200)
  gerarSenha(@Param('id') id: string, @Req() req: Request) {
    return this.usuarios.gerarSenhaNova(id, nomeDoLogado(req));
  }

  @Roles(UserRole.ADMIN)
  @Post()
  @HttpCode(201)
  criar(@Body() dto: CriarUsuarioDto) {
    return this.usuarios.criar(dto);
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id')
  atualizar(
    @Param('id') id: string,
    @Body() dto: AtualizarUsuarioDto,
    @Req() req: Request,
  ) {
    return this.usuarios.atualizar(id, dto, idDoLogado(req));
  }

  @Roles(UserRole.ADMIN)
  @Delete(':id')
  @HttpCode(200)
  async remover(@Param('id') id: string, @Req() req: Request) {
    await this.usuarios.remover(id, idDoLogado(req));
    return { ok: true };
  }
}
