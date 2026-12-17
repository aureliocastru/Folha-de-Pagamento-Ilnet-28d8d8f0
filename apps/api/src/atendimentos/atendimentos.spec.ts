import {
  MENSAGEM_DE_SOLUCAO,
  dataValida,
  interacaoQueMuda,
  lerAtendimento,
  osEstaAberta,
} from './atendimentos';

describe('atendimentos do IXC', () => {
  it('soluciona por uma interação, como Ações → Interagir', () => {
    expect(
      interacaoQueMuda(
        { id: '2', id_cliente: '1332', menssagem: 'Sem conexão', id_assunto: '24' },
        'S',
        MENSAGEM_DE_SOLUCAO,
      ),
    ).toMatchObject({
      id_ticket: '2',
      id_cliente: '1332',
      mensagem_ticket: 'Sem conexão',
      mensagem: 'Finalizado para correção',
      visibilidade_mensagens: 'PU',
      existe_pendencia_externa: '0',
      su_status: 'S',
      assunto_ticket: '',
    });
  });

  it('O.S. aberta é a que não está finalizada nem cancelada', () => {
    expect(osEstaAberta({ status: 'AG' })).toBe(true);
    expect(osEstaAberta({ status: 'EX' })).toBe(true);
    expect(osEstaAberta({ status: 'F' })).toBe(false);
    expect(osEstaAberta({ status: 'C' })).toBe(false);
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
