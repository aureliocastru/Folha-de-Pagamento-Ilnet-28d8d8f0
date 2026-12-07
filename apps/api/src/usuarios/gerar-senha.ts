import { randomInt } from 'node:crypto';

/**
 * Uma senha para passar de boca ou por mensagem: dez letras e números, sem os
 * que se confundem (0/O, 1/l/I).
 */
export function gerarSenha(tamanho = 10): string {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: tamanho }, () => letras[randomInt(letras.length)]).join('');
}
