import { lerStatusAuditoria } from '../ixc/ixc.financeiro';
import { parseIxcId } from '../ixc/ixc.parse';
import { barrasDoBoleto, modulo10 } from '../modobank/modobank.client';
import { comoPagar, cpfValido } from './pagamentos-no-banco.regras';

/** Se a conta está pronta para ir ao banco, e o que falta quando não está. */
export interface Aptidao {
  apta: boolean;
  /** Apta: por onde vai. Não apta: o que corrigir. */
  motivo: string;
}

/**
 * A conta está pronta para mandar ao ModoBank? É o check verde da lista
 * (pedido do dono, 29/12/2026): PIX ou código de barras preenchido e correto.
 *
 * "Correto" aqui é o que se confere sem perguntar ao banco: os dígitos de
 * conferência do boleto, do CPF/CNPJ e do copia e cola, e o formato da chave.
 * Se a chave existe e de quem é, só o banco diz — e a janela de pagar mostra.
 *
 * Lê o título pela mesma regra do envio (`comoPagar`): o check nunca fala de um
 * código que não é o que vai.
 */
export function aptidaoParaPagar(
  raw: Record<string, unknown>,
  contaDoBanco: number,
  /** O QR Pix da guia que entrou pelos Impostos, quando o título é dela. */
  pixDaGuia: string | null = null,
): Aptidao {
  const nao = (motivo: string): Aptidao => ({ apta: false, motivo });

  if (lerStatusAuditoria(raw) === 'R') return nao('Reprovada na auditoria do IXC');
  if (String(raw.comunicado ?? '').trim().toUpperCase() === 'S') {
    return nao('Já foi mandada ao ModoBank pela tela do IXC');
  }

  const como = comoPagar(raw);
  if (!como) {
    if (/pix/i.test(String(raw.tipo_pagamento ?? ''))) return nao('Falta a chave PIX');
    return nao(
      String(raw.codigo_barras ?? '').replace(/\D/g, '')
        ? 'Código de barras incompleto'
        : 'Falta o PIX ou o código de barras',
    );
  }

  let certo: string;
  if (como.forma === 'BOLETO') {
    if (como.codigo.startsWith('8')) {
      if (!pixDaGuia) return nao('Guia ou conta de consumo: o banco só paga pelo QR Code PIX');
      certo = 'PIX da guia conferido';
    } else {
      if (!boletoValido(como.codigo)) return nao('Código de barras errado: os dígitos não conferem');
      certo = 'Código de barras conferido';
    }
  } else if (como.copiaECola) {
    if (!copiaEColaValido(como.codigo)) return nao('PIX copia e cola errado ou cortado');
    certo = 'PIX copia e cola conferido';
  } else {
    if (!chaveValida(como.chave)) return nao('Chave PIX errada: confira a chave');
    certo = 'Chave PIX preenchida';
  }

  // Noutra conta, o Pagar dá baixa em vez de mandar ao banco.
  const conta = parseIxcId(raw.id_contas);
  if (conta !== null && conta !== contaDoBanco) {
    return nao(`${certo}, mas a conta de pagamento não é a do ModoBank. Toque em Atualizar`);
  }
  return { apta: true, motivo: `Pronta para mandar ao banco. ${certo}` };
}

/** Boleto bancário: linha de 47 ou código de barras de 44, com os dígitos certos. */
export function boletoValido(codigo: string): boolean {
  let barras = codigo;
  if (codigo.length === 47) {
    const campos: Array<[string, string]> = [
      [codigo.slice(0, 9), codigo[9]],
      [codigo.slice(10, 20), codigo[20]],
      [codigo.slice(21, 31), codigo[31]],
    ];
    if (campos.some(([campo, digito]) => modulo10(campo) !== Number(digito))) return false;
    barras = barrasDoBoleto(codigo) ?? '';
  }
  if (barras.length !== 44) return false;

  // O dígito geral: pesos de 2 a 9 da direita para a esquerda, módulo 11.
  const resto = barras.slice(0, 4) + barras.slice(5);
  let soma = 0;
  for (let i = resto.length - 1, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) {
    soma += Number(resto[i]) * peso;
  }
  const digito = 11 - (soma % 11);
  return Number(barras[4]) === (digito > 9 ? 1 : digito);
}

/** A chave, já do jeito do banco (`chaveParaOBanco`), tem cara de chave Pix. */
export function chaveValida(chave: string): boolean {
  if (chave.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(chave);
  if (/^\d{11}$/.test(chave)) return cpfValido(chave);
  if (/^\d{14}$/.test(chave)) return cnpjValido(chave);
  if (chave.startsWith('+')) return /^\+55[1-9]{2}\d{8,9}$/.test(chave);
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(chave);
}

export function cnpjValido(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digito = (ate: number) => {
    let soma = 0;
    for (let i = ate - 1, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) {
      soma += Number(cnpj[i]) * peso;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(12) === Number(cnpj[12]) && digito(13) === Number(cnpj[13]);
}

/** O copia e cola termina no CRC-16 de tudo o que vem antes: cortado, não bate. */
export function copiaEColaValido(codigo: string): boolean {
  const s = codigo.trim();
  if (!/^000201/.test(s) || !/6304[0-9a-f]{4}$/i.test(s)) return false;
  const corpo = s.slice(0, -4);
  const esperado = parseInt(s.slice(-4), 16);
  // Nome com acento: há banco que conta os bytes em UTF-8 e banco que conta em latin1.
  return (['utf8', 'latin1'] as const).some((c) => crc16(Buffer.from(corpo, c)) === esperado);
}

/** CRC-16/CCITT-FALSE, o do BR Code. */
export function crc16(bytes: Buffer): number {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc;
}
