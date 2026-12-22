import type { IxcClient } from '../ixc/ixc.client';
import { boletosAPagar, comoBuscar, edicaoDoNaoBloquear, enderecoDoContrato, lerPdf, lerPix, lerResposta, mudouSemPedir, ultimosPagamentos, type Linha } from './desbloqueio';
import { DesbloqueioService } from './desbloqueio.service';

const titulo = (id: number, venc: string, extra: Linha = {}): Linha => ({
  id: String(id), status: 'A', liberado: 'S', data_vencimento: venc, pagamento_data: '0000-00-00',
  valor: '99.99', valor_aberto: '99.99', linha_digitavel: '', ...extra,
});

describe('desbloqueio: o que se lê do IXC', () => {
  it('busca: CPF e CNPJ ganham a máscara do IXC; nome vai por palavras', () => {
    expect(comoBuscar('60229053386')).toMatchObject({ valores: expect.arrayContaining(['602.290.533-86']) });
    expect(comoBuscar('602.290.533-86')).toEqual(comoBuscar('60229053386'));
    expect(comoBuscar('12345678000195')).toEqual({ campo: 'cnpj_cpf', valores: ['12.345.678/0001-95'] });
    expect(comoBuscar('12.345.678/0001-95')).toEqual(comoBuscar('12345678000195'));
    expect(comoBuscar(' maria  santos ')).toEqual({ campo: 'razao', palavras: ['maria', 'santos'] });
    expect(comoBuscar('jo')).toBeNull();
  });

  it('pagamentos: os 3 últimos, sem o renegociado, com os dias de atraso', () => {
    const pago = (id: number, venc: string, em: string, extra: Linha = {}) =>
      titulo(id, venc, { status: 'R', pagamento_data: em, valor_recebido: '99.99', ...extra });
    const r = ultimosPagamentos([
      pago(1, '2026-08-10', '2026-08-10'),
      pago(2, '2026-09-10', '2026-09-21', { pagamento_valor: '105.62' }),
      pago(3, '2026-10-10', '2026-10-08'),
      pago(4, '2026-11-10', '0000-00-00', { id_renegociacao: '9' }),
      pago(5, '2026-12-10', '2026-12-11'),
      titulo(6, '2026-12-20'),
    ]);
    expect(r.map((p) => [p.id, p.diasDeAtraso, p.valor])).toEqual([[5, 1, 99.99], [3, 0, 99.99], [2, 11, 105.62]]);
  });

  it('boletos: os vencidos; sem vencido, só o próximo — o que vence hoje não venceu', () => {
    const linha = '2'.repeat(47);
    const futuros = [titulo(3, '2027-02-10'), titulo(2, '2026-12-22', { linha_digitavel: linha })];
    expect(boletosAPagar(futuros, '2026-12-22')).toMatchObject([{ id: 2, vencido: false, codigoDeBarras: linha }]);
    const r = boletosAPagar(
      [...futuros, titulo(5, '2026-12-10'), titulo(4, '2026-11-10'), titulo(6, '2026-10-10', { status: 'C' })],
      '2026-12-22',
    );
    expect(r.map((b) => [b.id, b.diasDeAtraso, b.codigoDeBarras])).toEqual([[4, 42, null], [5, 12, null]]);
  });

  it('endereço: o do contrato, ou o do cadastro quando o contrato manda usar', () => {
    const cidades = new Map([[637, 'São Mateus']]);
    const cliente = { endereco: 'Rua B', numero: '2', bairro: 'Vila', cidade: '637' };
    const contrato = { endereco: 'Rua A', numero: '1', bairro: 'Centro', cidade: '637', apartamento: '0', endereco_padrao_cliente: 'N' };
    expect(enderecoDoContrato(contrato, cliente, cidades)).toBe('Rua A, 1 · Centro · São Mateus');
    expect(enderecoDoContrato({ ...contrato, endereco_padrao_cliente: 'S' }, cliente, cidades)).toBe('Rua B, 2 · Vila · São Mateus');
  });

  it('Pix: acha o copia e cola onde ele vier', () => {
    expect(lerPix({ pix: { qrCode: { qrcode: '000201AB' }, dadosPix: { valor: { original: '10.50' } } } })).toEqual({ codigo: '000201AB', valor: 10.5 });
    expect(lerPix({ type: 'success' })).toBeNull();
  });
});

describe('desbloqueio: as respostas do IXC', () => {
  const pagina = '<!DOCTYPE html><html><style>a{b:c}</style><body>Falhou {"type":"error","message":"Sem <b>permissão</b>"}</body></html>';

  it('a recusa numa página HTML é recusa, com o motivo', () => {
    expect(lerResposta(pagina)).toEqual({ erro: true, texto: 'Sem permissão' });
    expect(lerResposta(JSON.stringify(pagina))).toEqual({ erro: true, texto: 'Sem permissão' });
    // Como o temporário respondeu no contrato 2011, em 22/12/2026.
    expect(lerResposta({ tipo: 'erro', codigo: '113', mensagem: 'Não está disponível, \r\n      este recurso foi usado.' })).toEqual({ erro: true, texto: 'Não está disponível, este recurso foi usado.' });
    expect(lerResposta({ type: 'success', message: 'ok' })).toEqual({ erro: false, texto: 'ok' });
    expect(lerResposta('<p>Página sem permissão</p>')).toEqual({ erro: false, texto: 'Página sem permissão' });
  });

  it('PDF: em base64, com ou sem aspas; a página de erro não é PDF', () => {
    const pdf = Buffer.from('%PDF-1.7 teste');
    expect(lerPdf(Buffer.from(`"${pdf.toString('base64')}"`))).toEqual(pdf);
    expect(lerPdf(pdf)).toEqual(pdf);
    expect(lerPdf(Buffer.from(pagina))).toBeNull();
  });
});

describe('desbloqueio: o pedido ao IXC', () => {
  let contrato: Linha;
  let titulos: Linha[];
  let action: jest.Mock;
  let update: jest.Mock;
  let service: DesbloqueioService;

  beforeEach(() => {
    contrato = { id: '50', id_cliente: '1', status: 'A', status_internet: 'CA' };
    titulos = [];
    action = jest.fn(async () => {
      contrato = { ...contrato, status_internet: 'A', nao_bloquear_ate: '2026-12-25' };
      return { type: 'success' };
    });
    update = jest.fn(async (_t: string, _id: number, corpo: Linha) => {
      const [d, m, a] = String(corpo.nao_bloquear_ate).split('/');
      contrato = { ...contrato, nao_bloquear_ate: `${a}-${m}-${d}` };
      return { type: 'success' };
    });
    const ixc = {
      update,
      getById: jest.fn(async () => ({ ...contrato })),
      listAll: jest.fn(async () => titulos),
      action,
    };
    service = new DesbloqueioService(ixc as unknown as IxcClient);
    service.esperaMs = 1;
  });
  const pedir = (extra: { opcao?: 'confianca' | 'temporaria'; ciente?: boolean } = {}, cliente = 1) =>
    service.desbloquear(cliente, 50, { opcao: 'confianca', ...extra }, 'Ana');

  it('cada opção vai ao seu recurso, com o campo que a documentação pede', async () => {
    await expect(pedir()).resolves.toEqual({ liberadoAte: '2026-12-25' });
    expect(action).toHaveBeenLastCalledWith('desbloqueio_confianca', { id: '50' });
    contrato.status_internet = 'CA';
    await pedir({ opcao: 'temporaria' });
    expect(action).toHaveBeenLastCalledWith('cliente_contrato_btn_lib_temp_24722', { id: '50', get_id: '50' });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('não envia: contrato de outro cliente, inativo, já ativo, manual sem ciência', async () => {
    await expect(pedir({}, 2)).rejects.toThrow(/não é deste cliente/);
    contrato.status = 'I';
    await expect(pedir()).rejects.toThrow(/não está ativo/);
    contrato = { ...contrato, status: 'A', status_internet: 'A' };
    await expect(pedir()).rejects.toThrow(/já está ativa/);
    contrato.status_internet = 'CM';
    await expect(pedir()).rejects.toThrow(/manual/);
    expect(action).not.toHaveBeenCalled();
    await expect(pedir({ ciente: true })).resolves.toBeDefined();
  });

  it('a recusa aparece com o motivo do IXC, e não se repete', async () => {
    action.mockRejectedValue(new Error('IXC (/desbloqueio_confianca): Recurso <b>já utilizado</b>'));
    await expect(pedir()).rejects.toThrow('O IXC recusou: Recurso já utilizado');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('a recusa que vem numa página HTML também aparece', async () => {
    action.mockResolvedValue('<html>{"type":"error","message":"Sem permissão"}</html>');
    await expect(pedir()).rejects.toThrow('O IXC recusou: Sem permissão');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('o IXC diz ok e o contrato segue bloqueado: não é sucesso', async () => {
    action.mockResolvedValue({ type: 'success', message: 'ok' });
    await expect(pedir()).rejects.toThrow(/continua bloqueado/);
  });

  it('a conexão caiu depois de liberar: vale o contrato, sem reenviar', async () => {
    action.mockImplementation(async () => {
      contrato.status_internet = 'A';
      throw new Error('Não foi possível contatar o IXC (/x): timeout');
    });
    await expect(pedir()).resolves.toBeDefined();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('dois pedidos juntos: só um vai', async () => {
    const r = await Promise.allSettled([pedir(), pedir({ opcao: 'temporaria' })]);
    expect(r.map((x) => x.status)).toEqual(['fulfilled', 'rejected']);
    expect(action).toHaveBeenCalledTimes(1);
  });

  const emDias = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  it('não bloquear até: no liberado grava a data; no bloqueado libera antes', async () => {
    contrato = { ...contrato, status_internet: 'A', nao_bloquear_ate: '0000-00-00', data_ativacao: '2026-03-19', obs: 'x' };
    const ate = emDias(10);
    await expect(service.naoBloquearAte(1, 50, { ate }, 'Ana')).resolves.toEqual({ liberadoAte: ate, liberou: false });
    expect(action).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith('cliente_contrato', 50, expect.objectContaining({ id_cliente: '1', obs: 'x', data_ativacao: '19/03/2026', nao_bloquear_ate: ate.split('-').reverse().join('/') }));
    contrato.status_internet = 'CA';
    await expect(service.naoBloquearAte(1, 50, { ate }, 'Ana')).resolves.toMatchObject({ liberou: true });
    expect(action).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledWith('cliente_contrato_15464', { id_contrato: '50' });
  });

  it('não bloquear até: data errada, outro cliente e manual sem ciência não vão ao IXC', async () => {
    for (const ate of [emDias(-3), emDias(400), '2026-02-x1']) {
      await expect(service.naoBloquearAte(1, 50, { ate }, 'Ana')).rejects.toThrow(/Escolha uma data/);
    }
    await expect(service.naoBloquearAte(2, 50, { ate: emDias(5) }, 'Ana')).rejects.toThrow(/não é deste cliente/);
    contrato.status_internet = 'CM';
    await expect(service.naoBloquearAte(1, 50, { ate: emDias(5) }, 'Ana')).rejects.toThrow(/manual/);
    expect(action).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('não bloquear até: se outro campo do contrato mudou, avisa qual', async () => {
    contrato = { ...contrato, status_internet: 'A', endereco: 'Rua A' };
    update.mockImplementation(async () => {
      contrato = { ...contrato, endereco: '' };
      return { type: 'success' };
    });
    await expect(service.naoBloquearAte(1, 50, { ate: emDias(5) }, 'Ana')).rejects.toThrow(/outros campos.*endereco/);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('a edição leva o contrato inteiro; vazio e zero não contam como mudança', () => {
    expect(edicaoDoNaoBloquear({ id: '1', data: '0000-00-00', obs: '' }, '2026-12-30')).toEqual({ id: '1', data: '0000-00-00', obs: '', nao_bloquear_ate: '30/12/2026' });
    expect(mudouSemPedir({ a: '0000-00-00', b: '0.00', c: 'x', nao_bloquear_ate: '' }, { a: '', b: '', c: 'y', nao_bloquear_ate: '2026-12-30' })).toEqual(['c']);
  });

  it('Pix só do boleto em aberto daquele cliente', async () => {
    titulos = [titulo(9, '2026-01-10')];
    action.mockResolvedValue({ pix: { qrCode: { qrcode: '000201X' } } });
    await expect(service.pix(1, 9, 'Ana')).resolves.toEqual({ codigo: '000201X', valor: 99.99 });
    await expect(service.pix(1, 8, 'Ana')).rejects.toThrow(/já não está em aberto/);
  });
});
