import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { FreioDeLogin, lugarDoPedido } from './freio-de-login';
import { Public } from './public.decorator';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly freio: FreioDeLogin,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const lugar = lugarDoPedido(req);
    this.freio.tentar(dto.email, lugar);
    try {
      const sessao = await this.auth.login(dto.email, dto.senha);
      this.freio.acertou(dto.email, lugar);
      return sessao;
    } catch (err) {
      if (!(err instanceof UnauthorizedException)) this.freio.desfazer(dto.email, lugar);
      throw err;
    }
  }

  /** Retorna o usuário autenticado (valida o token). */
  @Get('me')
  me(@Req() req: Request) {
    return req.user;
  }
}
