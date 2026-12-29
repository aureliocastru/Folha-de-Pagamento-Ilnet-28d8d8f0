import { aptidaoParaPagar, copiaEColaValido, crc16 } from './aptidao-para-pagar';

const BANCO = 18;
const apta = (raw: Record<string, unknown>, guia: string | null = null) =>
  aptidaoParaPagar({ id: '1', id_contas: '18', ...raw }, BANCO, guia);
// Exemplo público de boleto do Banco do Brasil.
const LINHA = '00190500954014481606906809350314337370000000100';
const BARRAS = '00193373700000001000500940144816060680935031';

describe('aptidaoParaPagar', () => {
  it('boleto com os dígitos certos está apto, pela linha ou pelas barras', () => {
    expect(apta({ tipo_pagamento: 'Boleto', codigo_barras: LINHA }).apta).toBe(true);
    expect(apta({ tipo_pagamento: 'Boleto', codigo_barras: BARRAS }).apta).toBe(true);
  });

  it('um número trocado, ou faltando, tira o check', () => {
    for (const i of [2, 15, 25, 32, 40, 46]) {
      const errado = LINHA.slice(0, i) + ((Number(LINHA[i]) + 1) % 10) + LINHA.slice(i + 1);
      expect(apta({ tipo_pagamento: 'Boleto', codigo_barras: errado }).apta).toBe(false);
    }
    expect(apta({ codigo_barras: LINHA.slice(0, 30) }).motivo).toMatch(/incompleto/);
  });

  it('sem nada preenchido, diz o que falta', () => {
    expect(apta({ tipo_pagamento: 'Boleto' })).toEqual({
      apta: false,
      motivo: 'Falta o PIX ou o código de barras',
    });
    expect(apta({ tipo_pagamento: 'Pix' }).motivo).toBe('Falta a chave PIX');
  });

  it('chave Pix: cada tipo certo passa, o errado não', () => {
    for (const chave of [
      '529.982.247-25',
      '11.222.333/0001-81',
      '(98) 98888-7777',
      'Fulano@Email.com',
      '123e4567e89b12d3a456426614174000',
    ]) {
      expect([chave, apta({ tipo_pagamento: 'Pix', chave_pix: chave }).apta]).toEqual([chave, true]);
    }
    for (const chave of ['529.982.247-24', '11.222.333/0001-80', 'fulano@email', '12345', 'a combinar']) {
      expect([chave, apta({ tipo_pagamento: 'Pix', chave_pix: chave }).apta]).toEqual([chave, false]);
    }
  });

  it('copia e cola: o CRC confere; cortado ou mexido, não', () => {
    expect(crc16(Buffer.from('123456789'))).toBe(0x29b1);
    const corpo =
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    const qr = `${corpo}1D3D`;
    expect(copiaEColaValido(qr)).toBe(true);
    expect(apta({ tipo_pagamento: 'Pix', chave_pix: qr }).apta).toBe(true);
    expect(apta({ tipo_pagamento: 'Pix', chave_pix: qr.slice(0, -10) }).apta).toBe(false);
    expect(copiaEColaValido(qr.replace('Fulano', 'Fulana'))).toBe(false);
  });

  it('guia de arrecadação só com o QR Pix', () => {
    const guia = { tipo_pagamento: 'Boleto', codigo_barras: '8'.padEnd(48, '1') };
    expect(apta(guia).motivo).toMatch(/QR Code PIX/);
    expect(apta(guia, '000201…').apta).toBe(true);
  });

  it('reprovada, já mandada pelo IXC ou de outra conta não está pronta', () => {
    const boa = { tipo_pagamento: 'Boleto', codigo_barras: LINHA };
    expect(apta({ ...boa, comunicado: 'S' }).apta).toBe(false);
    expect(apta({ ...boa, id_contas: '14' }).motivo).toMatch(/Atualizar/);
    // Sem conta no título, paga pela padrão, que é a do banco.
    expect(apta({ ...boa, id_contas: '' }).apta).toBe(true);
  });
});
