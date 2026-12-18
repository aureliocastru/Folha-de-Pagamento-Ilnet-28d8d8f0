import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class LoginDto {
  /** O usuário: um e-mail ou qualquer nome que o administrador deu ao login. */
  @IsString()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @MinLength(6)
  senha!: string;
}
