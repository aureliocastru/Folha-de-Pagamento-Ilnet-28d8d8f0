import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const numeroOuIndefinido = ({ value }: { value: unknown }) =>
  value === '' || value == null ? undefined : Number(value);

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Um boleto avulso novo em Receitas Diversas. */
export class GerarBoletoDto {
  @Transform(numeroOuIndefinido)
  @IsNumber({}, { message: 'Informe o valor.' })
  @Min(0.01, { message: 'O valor precisa ser maior que zero.' })
  valor!: number;

  /** Vazio = hoje. */
  @IsOptional()
  @Matches(DIA, { message: 'O vencimento precisa estar no formato AAAA-MM-DD.' })
  vencimento?: string;

  /** O que vai na observação do título: do que é o dinheiro. */
  @IsString()
  @MinLength(1, { message: 'Diga do que é o boleto.' })
  @MaxLength(250)
  descricao!: string;
}

/** A baixa: em que conta entrou, em que dia, como e quanto. */
export class ReceberBoletoDto {
  @Transform(numeroOuIndefinido)
  @IsInt({ message: 'Escolha a conta que recebeu.' })
  @Min(1)
  contaId!: number;

  /** Vazio = o dia do vencimento. */
  @IsOptional()
  @Matches(DIA, { message: 'A data precisa estar no formato AAAA-MM-DD.' })
  data?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4)
  tipo?: string;

  /** Vazio = o valor em aberto do título. */
  @IsOptional()
  @Transform(numeroOuIndefinido)
  @IsNumber()
  @Min(0.01)
  valor?: number;
}
