import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** Por quanto tempo um erro de senha continua contando. */
export const JANELA_DO_FREIO_MS = 15 * 60_000;

/** Quantos erros cabem na janela, por jeito de tentar. */
export const TETOS = {
  /** O mesmo login, do mesmo lugar: quem erra de verdade para cedo. */
  loginDoLugar: 10,
  /** O mesmo login, de qualquer lugar: quem troca de endereço a cada palpite. */
  login: 30,
  /** O mesmo lugar, em qualquer login: uma senha comum testada em todos. */
  lugar: 60,
};

/**
 * O freio de quem tenta adivinhar senha na tela de entrada.
 *
 * A tentativa é contada **antes** de a senha ser conferida, e devolvida quando
 * ela acerta: contando só depois do erro, mil pedidos disparados juntos
 * passariam todos antes de o primeiro ser anotado.
 *
 * Fica na memória: é uma api só, e a contagem zerar num reinício não abre porta
 * que o tempo não abriria.
 */
@Injectable()
export class FreioDeLogin {
  private readonly tentativas = new Map<string, number[]>();

  /** Anota a tentativa, ou recusa quando já houve erros demais. */
  tentar(login: string, lugar: string): void {
    const contas = this.contas(login, lugar);
    if (contas.some(([chave, teto]) => this.recentes(chave).length >= teto)) {
      throw new HttpException(
        'Muitas tentativas erradas. Espere 15 minutos e tente de novo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const agora = Date.now();
    for (const [chave] of contas) {
      this.tentativas.set(chave, [...this.recentes(chave), agora]);
    }
    this.limpar();
  }

  /** Entrou: os erros daquele login deixam de contar. */
  acertou(login: string, lugar: string): void {
    const [doLugar, doLogin] = this.contas(login, lugar);
    this.tentativas.delete(doLugar[0]);
    this.tentativas.delete(doLogin[0]);
    this.devolver(this.contas(login, lugar)[2][0]);
  }

  /** A tentativa não chegou a ser um erro de senha (o banco fora, por exemplo). */
  desfazer(login: string, lugar: string): void {
    for (const [chave] of this.contas(login, lugar)) this.devolver(chave);
  }

  private contas(login: string, lugar: string): Array<[string, number]> {
    const quem = login.trim().toLowerCase();
    return [
      [`login-do-lugar:${quem}|${lugar}`, TETOS.loginDoLugar],
      [`login:${quem}`, TETOS.login],
      [`lugar:${lugar}`, TETOS.lugar],
    ];
  }

  private devolver(chave: string): void {
    const lista = this.recentes(chave).slice(0, -1);
    if (lista.length) this.tentativas.set(chave, lista);
    else this.tentativas.delete(chave);
  }

  private recentes(chave: string): number[] {
    const desde = Date.now() - JANELA_DO_FREIO_MS;
    return (this.tentativas.get(chave) ?? []).filter((t) => t > desde);
  }

  /** Esquece o que já venceu, para o mapa não crescer sem fim. */
  private limpar(): void {
    if (this.tentativas.size < 5000) return;
    for (const chave of [...this.tentativas.keys()]) {
      if (this.recentes(chave).length === 0) this.tentativas.delete(chave);
    }
  }
}

/**
 * De onde vem o pedido, como o proxy de entrada o viu.
 *
 * O `X-Forwarded-For` chega assim: o que o navegador quiser escrever, depois
 * quem o proxy de entrada viu e, por último, o próprio proxy (posto pelo nginx
 * daqui). O primeiro item é de quem pede e não vale como prova; vale o
 * penúltimo.
 */
export function lugarDoPedido(req: Request): string {
  const cabecalho = req.headers['x-forwarded-for'];
  const partes = (Array.isArray(cabecalho) ? cabecalho.join(',') : (cabecalho ?? ''))
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return partes.at(-2) ?? partes.at(-1) ?? req.ip ?? 'desconhecido';
}
