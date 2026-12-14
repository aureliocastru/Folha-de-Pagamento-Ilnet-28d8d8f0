import { comoRecebeu, descricaoDaIndicacao, ehIndicacao } from './indicacoes.service';

describe('recibo de indicação', () => {
  it('reconhece a categoria pelo nome, sem acento, ou pela mãe', () => {
    expect(ehIndicacao(['Indicação'])).toBe(true);
    expect(ehIndicacao(['INDICACAO DE CLIENTES'])).toBe(true);
    expect(ehIndicacao(['Pagamentos', 'Indicações'])).toBe(true);
    expect(ehIndicacao(['Combustível', null])).toBe(false);
  });

  it('põe "indicação" na frente da observação que não a diz', () => {
    expect(descricaoDaIndicacao('')).toBe('indicação de cliente');
    expect(descricaoDaIndicacao('cliente  Fulano')).toBe('indicação de cliente — cliente Fulano');
    expect(descricaoDaIndicacao('Indicação do cliente Fulano')).toBe('Indicação do cliente Fulano');
  });

  it('diz como o dinheiro chegou pelo tipo de pagamento', () => {
    expect(comoRecebeu('Pix')).toBe('por Pix');
    expect(comoRecebeu('Boleto')).toBe('por boleto');
    expect(comoRecebeu('Dinheiro')).toBe('em dinheiro');
    expect(comoRecebeu(null)).toBeNull();
  });
});
