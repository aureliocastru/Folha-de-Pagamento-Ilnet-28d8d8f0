import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { BoletosService } from './boletos.service';
import { buildBoletoAvulsoPayload, buildBaixaBoletoPayload } from './boletos.ixc';

/**
 * O que este arquivo protege:
 *
 *  - o boleto nasce em Receitas Diversas (cliente 1623, contrato avulso 5599),
 *    na carteira 12 e no plano 174 — como os que a tela do IXC cria ali;
 *  - valor que o IXC gravou diferente do pedido não fica lá: o título é
 *    apagado e vai de novo com vírgula; errado de novo, apaga e recusa;
 *  - a baixa leva a conta escolhida e o planejamento dela, e o dia do
 *    vencimento quando ninguém disse outro;
 *  - título de outro cliente ou já pago não é baixado.
 */

function raw(id: number, extra: Record<string, unknown> = {}) {
  return {
    id: String(id),
    id_cliente: '1623',
    valor: '32.00',
    valor_aberto: '32.00',
    valor_recebido: '0.00',
    data_emissao: '2026-12-21',
    data_vencimento: '2026-12-28',
    status: 'A',
    obs: 'devolucao malharia',
    id_carteira_cobranca: '12',
    id_contrato_avulso: '5599',
    ...extra,
  };
}

function montar(opts: { lidos?: Array<Record<string, unknown> | null> } = {}) {
  const lidos = [...(opts.lidos ?? [])];
  const ixc = {
    list: jest.fn(),
    create: jest.fn().mockResolvedValueOnce({ id: 900001, raw: {} }).mockResolvedValueOnce({ id: 900002, raw: {} }),
    getById: jest.fn(async () => lidos.shift() ?? null),
    remove: jest.fn().mockResolvedValue({}),
    action: jest.fn().mockResolvedValue({ type: 'success' }),
  };
  const caixa = {
    listarCaixas: jest.fn().mockResolvedValue({
      tabela: 'contas',
      caixas: [
        { id: 18, nome: 'Modobank', tipo: null, razaoId: 230 },
        { id: 3, nome: 'CX - Aurelio', tipo: null, razaoId: null },
      ],
    }),
  };
  const config = { obter: jest.fn().mockResolvedValue({ caixaTabelaContas: 'contas' }) };
  const service = new BoletosService(ixc as never, caixa as never, config as never);
  return { service, ixc };
}

describe('buildBoletoAvulsoPayload', () => {
  it('nasce em Receitas Diversas, carteira 12, plano 174, sem contrato de cobrança', () => {
    const corpo = buildBoletoAvulsoPayload({
      valor: 32,
      descricao: 'Devolução — malharia',
      emissao: new Date(Date.UTC(2026, 11, 21)),
      vencimento: new Date(Date.UTC(2026, 11, 28)),
    });
    expect(corpo).toMatchObject({
      id_cliente: '1623',
      id_contrato: '0',
      id_contrato_avulso: '5599',
      id_carteira_cobranca: '12',
      id_conta: '174',
      data_emissao: '21/12/2026',
      data_vencimento: '28/12/2026',
      valor: '32.00',
      status: 'A',
      liberado: 'S',
      obs: 'Devolucao malharia',
    });
    expect(
      buildBoletoAvulsoPayload(
        { valor: 1234.5, descricao: 'x', emissao: new Date(), vencimento: new Date() },
        'virgula',
      ).valor,
    ).toBe('1234,50');
  });
});

describe('BoletosService.gerar', () => {
  it('devolve o título lido do IXC quando o valor bateu', async () => {
    const { service, ixc } = montar({ lidos: [raw(900001)] });
    const b = await service.gerar({ valor: 32, vencimento: '2999-01-01', descricao: 'malharia' });
    expect(b.id).toBe(900001);
    expect(ixc.create).toHaveBeenCalledTimes(1);
    expect(ixc.remove).not.toHaveBeenCalled();
  });

  it('valor gravado errado: apaga e tenta com vírgula', async () => {
    const { service, ixc } = montar({ lidos: [raw(900001, { valor: '3200.00' }), raw(900002)] });
    const b = await service.gerar({ valor: 32, vencimento: '2999-01-01', descricao: 'malharia' });
    expect(ixc.remove).toHaveBeenCalledWith('fn_areceber', 900001);
    expect(ixc.create.mock.calls[1][1].valor).toBe('32,00');
    expect(b.id).toBe(900002);
  });

  it('errado nas duas: apaga as duas e recusa', async () => {
    const { service, ixc } = montar({
      lidos: [raw(900001, { valor: '3200.00' }), raw(900002, { valor: '0.32' })],
    });
    await expect(
      service.gerar({ valor: 32, vencimento: '2999-01-01', descricao: 'malharia' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(ixc.remove).toHaveBeenCalledTimes(2);
  });

  it('vencimento no passado é recusado antes de ir ao IXC', async () => {
    const { service, ixc } = montar();
    await expect(
      service.gerar({ valor: 32, vencimento: '2000-01-01', descricao: 'x' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(ixc.create).not.toHaveBeenCalled();
  });
});

describe('BoletosService.receber', () => {
  it('baixa na conta escolhida, com o planejamento dela, no dia do vencimento', async () => {
    const { service, ixc } = montar({ lidos: [raw(5), raw(5, { status: 'R', valor_aberto: '0.00' })] });
    const depois = await service.receber(5, { contaId: 18 }, 'Aurélio');
    expect(ixc.action).toHaveBeenCalledWith(
      'fn_areceber_recebimentos_baixas_novo',
      expect.objectContaining({
        id_receber: '5',
        conta_: '18',
        id_conta: '230',
        tipo_recebimento: 'T',
        data: '28/12/2026',
        valor_parcela: '32,00',
        valor_total_recebido: '32,00',
        vacrescimo: '0,00',
        historico: 'Rec. devolucao malharia - Aurelio',
      }),
    );
    expect(depois.status).toBe('R');
  });

  it('recebido a mais vira acréscimo', () => {
    const corpo = buildBaixaBoletoPayload({
      idReceber: 1, contaId: 18, planejamentoId: 230, tipo: 'D',
      data: new Date(Date.UTC(2026, 11, 30)), valorTitulo: 100, valorRecebido: 104.18, historico: 'x',
    });
    expect(corpo).toMatchObject({ vacrescimo: '4,18', vdesconto: '0,00', credito: '104,18' });
  });

  it('não baixa título de outro cliente nem já pago, nem em conta sem planejamento', async () => {
    let m = montar({ lidos: [raw(5, { id_cliente: '77' })] });
    await expect(m.service.receber(5, { contaId: 18 })).rejects.toBeInstanceOf(BadRequestException);
    m = montar({ lidos: [raw(5, { status: 'R' })] });
    await expect(m.service.receber(5, { contaId: 18 })).rejects.toBeInstanceOf(BadRequestException);
    m = montar({ lidos: [raw(5)] });
    await expect(m.service.receber(5, { contaId: 3 })).rejects.toBeInstanceOf(BadRequestException);
    expect(m.ixc.action).not.toHaveBeenCalled();
  });
});
