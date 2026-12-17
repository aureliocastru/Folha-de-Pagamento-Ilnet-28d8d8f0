import { corpoSolucionado, dataValida, lerAtendimento } from './atendimentos';

describe('atendimentos do IXC', () => {
  it('o PUT leva o registro inteiro, só com a situação trocada', () => {
    const linha = { id: '591', titulo: 'Sem internet', su_status: 'N', id_cliente: '10' };
    expect(corpoSolucionado(linha)).toEqual({ ...linha, su_status: 'S' });
    expect(linha.su_status).toBe('N');
  });

  it('campo vazio vai como texto vazio, e não null', () => {
    expect(corpoSolucionado({ id: '2', id_wfl_processo: null, su_status: 'N' })).toEqual({
      id: '2',
      id_wfl_processo: '',
      su_status: 'S',
    });
  });

  it('lê a linha crua do su_ticket', () => {
    expect(
      lerAtendimento({
        id: '7',
        protocolo: '2026001',
        data_criacao: '2026-09-23 11:36:39',
        su_status: 'N',
        titulo: 'Liberação',
        menssagem: 'Liberação por Comprovante de Pagamento',
        id_cliente: '55',
        id_assunto: '3',
        id_ticket_setor: '1',
        id_responsavel_tecnico: '65',
      }),
    ).toMatchObject({ id: 7, abertoEm: '2026-09-23 11:36:39', situacao: 'N', clienteId: 55, responsavelId: 65 });
    expect(lerAtendimento({ id: '0' })).toBeNull();
  });

  it('a data do filtro é AAAA-MM-DD e nada mais', () => {
    expect(dataValida('2026-11-30')).toBe(true);
    expect(dataValida("2026-11-30' OR 1")).toBe(false);
    expect(dataValida('30/11/2026')).toBe(false);
  });
});
