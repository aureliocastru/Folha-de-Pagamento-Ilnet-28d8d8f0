import { UserRole } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';
import { MODULOS } from '../../auth/modulos.guard';
import { AREAS_DO_COLABORADOR } from '../../colaborador/areas';

const email = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.toLowerCase().trim() : value;

export class CriarUsuarioDto {
  @IsString()
  @MinLength(2)
  nome!: string;

  /** O usuário com que se entra: um e-mail ou qualquer nome. */
  @Transform(email)
  @IsString()
  @MinLength(2, { message: 'O usuário precisa de pelo menos 2 letras' })
  email!: string;

  @IsString()
  @MinLength(8, { message: 'A senha precisa de pelo menos 8 caracteres' })
  senha!: string;

  /** Padrão RH: usa o app inteiro, menos o gerenciamento de logins. */
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  /** Os módulos que este login abre. Vazio = todos. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MODULOS.length)
  @IsIn(MODULOS as unknown as string[], { each: true })
  modulos?: string[];

  /** Um perfil criado. Com ele, o perfil manda nos módulos. */
  @IsOptional()
  @IsUUID('loose')
  perfilId?: string;

  /** Pode pagar contas (o administrador sempre pode). */
  @IsOptional()
  @IsBoolean()
  podePagar?: boolean;

  /** O colaborador que este login é. Ausente = achar pelo nome. */
  @IsOptional()
  @IsUUID('loose')
  funcionarioId?: string;

  /** O que da Minha área este login abre. Vazio = nada. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(AREAS_DO_COLABORADOR.length)
  @IsIn(AREAS_DO_COLABORADOR as unknown as string[], { each: true })
  minhaArea?: string[];
}

export class AtualizarUsuarioDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  nome?: string;

  @IsOptional()
  @Transform(email)
  @IsString()
  @MinLength(2, { message: 'O usuário precisa de pelo menos 2 letras' })
  email?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;

  /** Os módulos que este login abre. Vazio = todos. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MODULOS.length)
  @IsIn(MODULOS as unknown as string[], { each: true })
  modulos?: string[];

  /** Preenchido, define uma nova senha. */
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'A senha precisa de pelo menos 8 caracteres' })
  senha?: string;

  /** Um perfil criado; `null` volta para o perfil fixo. */
  @IsOptional()
  @IsUUID('loose')
  perfilId?: string | null;

  /** Pode pagar contas (o administrador sempre pode). */
  @IsOptional()
  @IsBoolean()
  podePagar?: boolean;

  /** O colaborador que este login é; `null` volta a achar pelo nome. */
  @IsOptional()
  @IsUUID('loose')
  funcionarioId?: string | null;

  /** O que da Minha área este login abre. Vazio = nada. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(AREAS_DO_COLABORADOR.length)
  @IsIn(AREAS_DO_COLABORADOR as unknown as string[], { each: true })
  minhaArea?: string[];
}

export class TrocarSenhaDto {
  @IsString()
  senhaAtual!: string;

  @IsString()
  @MinLength(8, { message: 'A senha precisa de pelo menos 8 caracteres' })
  novaSenha!: string;
}
