import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { IxcClient } from '../ixc/ixc.client';
import {
  NOME_DA_SITUACAO,
  SITUACOES_ABERTAS,
  dataValida,
  interacaoQueMuda,
  MENSAGEM_DE_OS_ABERTA,
  MENSAGEM_DE_SOLUCAO,
  osEstaAberta,
  lerAtendimento,
  type AtendimentoAberto,
  type SituacaoAberta,
} from './atendimentos';
import { OsDoIxcService } from '../os/os-do-ixc.service';

/** Quantos atendimentos um pedido de solucionar leva. A tela manda em lotes. */
export const LOTE_MAXIMO = 50;
/** Quantos PUTs vão ao IXC ao mesmo tempo. */
const EM_PARALELO = 4;

/**
 * A linha da lista, leve: são cem mil. Nome do cliente e descrição vêm à
 * parte (`detalhes`), só das linhas que a tela mostra — trazer tudo de uma vez
 * eram centenas de consultas ao IXC e dezenas de MB, e a tela não abria.
 */
export interface AtendimentoNaTela {
  id: number;
  protocolo: string;
  abertoEm: string;
  situacao: string;
  situacaoNome: string;
  titulo: string;
  /** As O.S. ainda abertas deste atendimento (`su_oss_chamado.id_ticket`). */
  osAbertas: number[];
  assunto: string;
  setor: string;
  responsavel: string;
}

export interface DetalheDoAtendimento {
  id: number;
  cliente: string;
  descricao: string;
}

/** Quanto vale a lista lida: o bastante para trocar de aba e voltar. */
const LISTA_VALE_MS = 2 * 60_000;

export interface ResultadoDoSolucionar {
  id: number;
  ok: boolean;
  motivo?: string;
}

function motivo(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

@Injectable()
export class AtendimentosService {
  private readonly logger = new Logger(AtendimentosService.name);
  private readonly lidas = new Map<string, { em: number; dados: Promise<AtendimentoNaTela[]> }>();

  constructor(
    private readonly ixc: IxcClient,
    private readonly osDoIxc: OsDoIxcService,
  ) {}

  /** Os atendimentos abertos nas situações pedidas, do mais antigo ao mais novo. */
  async abertos(
    situacoes: SituacaoAberta[],
    ate?: string,
    os?: 'com' | 'sem',
  ): Promise<AtendimentoNaTela[]> {
    const pedidas = situacoes.filter((s) => SITUACOES_ABERTAS.includes(s));
    if (pedidas.length === 0) throw new BadRequestException('Escolha ao menos uma situação.');
    if (ate !== undefined && !dataValida(ate)) throw new BadRequestException('Data inválida.');

    const chave = `${[...pedidas].sort().join(',')}|${ate ?? ''}|${os ?? ''}`;
    const guardada = this.lidas.get(chave);
    if (guardada && Date.now() - guardada.em < LISTA_VALE_MS) return guardada.dados;
    const dados = this.lerAbertos(pedidas, ate, os);
    this.lidas.set(chave, { em: Date.now(), dados });
    dados.catch(() => this.lidas.delete(chave));
    return dados;
  }

  private async lerAbertos(
    pedidas: SituacaoAberta[],
    ate?: string,
    os?: 'com' | 'sem',
  ): Promise<AtendimentoNaTela[]> {
    // Uma consulta por situação, com a situação no `qtype` — o filtro que o
    // IXC desta base respeita; a data vai no `grid_param`, como nos Pagamentos.
    const grid = ate ? [{ TB: 'su_ticket.data_criacao', OP: '<=', P: `${ate} 23:59:59` }] : undefined;
    const lendoOs = this.osAbertasPorAtendimento();
    const linhas = (
      await Promise.all(
        pedidas.map((s) =>
          this.ixc.listAll<Record<string, unknown>>(
            'su_ticket',
            {
              qtype: 'su_ticket.su_status',
              query: s,
              oper: '=',
              sortname: 'su_ticket.id',
              sortorder: 'asc',
              ...(grid ? { gridParam: grid } : {}),
            },
            { pageSize: 1000, maxPages: 300 },
          ),
        ),
      )
    ).flat();
    // A situação é conferida aqui de novo: se o IXC ignorasse o filtro, viriam
    // os solucionados junto, e a tela ofereceria solucionar o que já está.
    const osAbertas = await lendoOs;
    const lista = linhas
      .map(lerAtendimento)
      .filter((a): a is AtendimentoAberto => !!a && pedidas.includes(a.situacao as SituacaoAberta))
      .filter((a) => !ate || a.abertoEm.slice(0, 10) <= ate)
      .filter((a) => !os || (os === 'com') === osAbertas.has(a.id))
      .sort((a, b) => a.abertoEm.localeCompare(b.abertoEm) || a.id - b.id);

    const [assuntos, setores, responsaveis] = await Promise.all([
      this.osDoIxc.nomesDosAssuntos(),
      this.nomesDe('su_ticket_setor', ['setor']),
      this.nomesDe('funcionarios', ['funcionario']),
    ]);

    return lista.map((a) => ({
      id: a.id,
      protocolo: a.protocolo,
      abertoEm: a.abertoEm,
      situacao: a.situacao,
      titulo: a.titulo,
      situacaoNome: NOME_DA_SITUACAO[a.situacao] ?? a.situacao,
      osAbertas: osAbertas.get(a.id) ?? [],
      assunto: assuntos.get(a.assuntoId) ?? '',
      setor: setores.get(a.setorId) ?? '',
      responsavel: responsaveis.get(a.responsavelId) ?? '',
    }));
  }

  /** Cliente e descrição das linhas que a tela mostra — até 300 por pedido. */
  async detalhes(ids: number[]): Promise<DetalheDoAtendimento[]> {
    const unicos = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0).slice(0, 300);
    if (unicos.length === 0) return [];
    const res = await this.ixc.list<Record<string, unknown>>('su_ticket', {
      qtype: 'su_ticket.id',
      query: '0',
      oper: '>',
      rp: unicos.length,
      gridParam: [{ TB: 'su_ticket.id', OP: 'IN', P: unicos.join(',') }],
    });
    const linhas = res.registros
      .map(lerAtendimento)
      .filter((a): a is AtendimentoAberto => !!a && unicos.includes(a.id));
    const clientes = await this.nomesDosClientes(linhas.map((a) => a.clienteId));
    return linhas.map((a) => ({
      id: a.id,
      cliente: clientes.get(a.clienteId) ?? (a.clienteId ? `Cliente ${a.clienteId}` : ''),
      descricao: a.descricao,
    }));
  }

  /**
   * Os últimos atendimentos, só os campos de situação — para saber como esta
   * base grava a situação, sem dado de cliente.
   */
  async amostra(): Promise<Array<Record<string, unknown>>> {
    const res = await this.ixc.list<Record<string, unknown>>('su_ticket', {
      qtype: 'su_ticket.id',
      query: '0',
      oper: '>',
      rp: 8,
      sortname: 'su_ticket.id',
      sortorder: 'desc',
    });
    const os = await this.ixc.list<Record<string, unknown>>('su_oss_chamado', {
      qtype: 'su_oss_chamado.id',
      query: '0',
      oper: '>',
      rp: 3,
      sortname: 'su_oss_chamado.id',
      sortorder: 'desc',
    });
    const daOs = os.registros.map((l) =>
      Object.fromEntries(Object.entries(l).filter(([k]) => /ticket|^id$|^status$/.test(k))),
    );
    return res.registros.map((l) => ({
      daOs,
      id: l.id,
      total: res.total,
      su_status: l.su_status,
      status: l.status,
      data_criacao: l.data_criacao,
      id_ticket_setor: l.id_ticket_setor,
    }));
  }

  /** As interações de um atendimento, cruas — para copiar o que a tela do IXC grava. */
  async mensagens(id: number): Promise<Array<Record<string, unknown>>> {
    const res = await this.ixc.list<Record<string, unknown>>('su_mensagens', {
      qtype: 'su_mensagens.id_ticket',
      query: String(id),
      oper: '=',
      rp: 20,
      sortname: 'su_mensagens.id',
      sortorder: 'desc',
    });
    return res.registros;
  }

  /**
   * Muda a situação, um por um, com a interação que a tela do IXC grava
   * (Ações → Interagir): Solucionado, ou Em progresso para o que ainda tem O.S.
   * aberta. Cada atendimento é relido antes — para não mexer no que já
   * fecharam, e para não solucionar o que ganhou O.S. aberta desde a lista — e
   * depois (o IXC responde "ok" mesmo quando não grava): só conta como feito o
   * que voltou na situação pedida.
   */
  async mudar(ids: number[], para: 'S' | 'EP'): Promise<ResultadoDoSolucionar[]> {
    const unicos = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0);
    if (unicos.length === 0) throw new BadRequestException('Nenhum atendimento escolhido.');
    if (unicos.length > LOTE_MAXIMO) {
      throw new BadRequestException(`No máximo ${LOTE_MAXIMO} por vez.`);
    }

    // O que mudou não pode voltar à tela pela lista guardada.
    this.lidas.clear();
    const resultados: ResultadoDoSolucionar[] = [];
    for (let i = 0; i < unicos.length; i += EM_PARALELO) {
      const lote = unicos.slice(i, i + EM_PARALELO);
      resultados.push(...(await Promise.all(lote.map((id) => this.mudarUm(id, para)))));
    }
    return resultados;
  }

  private async mudarUm(id: number, para: 'S' | 'EP'): Promise<ResultadoDoSolucionar> {
    try {
      const linha = await this.ixc.getById<Record<string, unknown>>('su_ticket', 'su_ticket.id', id);
      if (!linha) return { id, ok: false, motivo: 'não achado no IXC' };
      const antes = String(linha.su_status ?? '');
      if (antes === para) return { id, ok: true, motivo: `já estava ${NOME_DA_SITUACAO[para]}` };
      if (!SITUACOES_ABERTAS.includes(antes as SituacaoAberta)) {
        return { id, ok: false, motivo: `está ${NOME_DA_SITUACAO[antes] ?? antes}` };
      }
      const os = await this.osAbertasDoAtendimento(id);
      if (para === 'S' && os.length > 0) {
        return { id, ok: false, motivo: `tem O.S. aberta (${os.join(', ')})` };
      }
      if (para === 'EP' && os.length === 0) {
        return { id, ok: false, motivo: 'não tem O.S. aberta' };
      }

      await this.ixc.create(
        'su_mensagens',
        interacaoQueMuda(linha, para, para === 'S' ? MENSAGEM_DE_SOLUCAO : MENSAGEM_DE_OS_ABERTA),
      );

      const depois = await this.ixc.getById<Record<string, unknown>>('su_ticket', 'su_ticket.id', id);
      const agora = String(depois?.su_status ?? '');
      if (agora !== para) {
        this.logger.warn(`Atendimento ${id}: IXC aceitou e continuou ${agora || 'sem situação'}.`);
        return { id, ok: false, motivo: `o IXC não gravou (continua ${NOME_DA_SITUACAO[agora] ?? agora})` };
      }
      this.logger.log(`Atendimento ${id}: ${antes} → ${para}.`);
      return { id, ok: true };
    } catch (e) {
      return { id, ok: false, motivo: motivo(e) };
    }
  }

  /** ticket → as O.S. dele que não estão finalizadas nem canceladas. Uma leitura só. */
  private async osAbertasPorAtendimento(): Promise<Map<number, number[]>> {
    const linhas = await this.ixc.listAll<Record<string, unknown>>(
      'su_oss_chamado',
      {
        qtype: 'su_oss_chamado.status',
        query: 'F',
        oper: '!=',
        sortname: 'su_oss_chamado.id',
        sortorder: 'asc',
      },
      { pageSize: 1000, maxPages: 100 },
    );
    const porTicket = new Map<number, number[]>();
    for (const l of linhas) {
      if (!osEstaAberta(l)) continue;
      const ticket = Number(l.id_ticket ?? 0);
      if (!(ticket > 0)) continue;
      const lista = porTicket.get(ticket) ?? [];
      lista.push(Number(l.id));
      porTicket.set(ticket, lista);
    }
    return porTicket;
  }

  private async osAbertasDoAtendimento(id: number): Promise<number[]> {
    const res = await this.ixc.list<Record<string, unknown>>('su_oss_chamado', {
      qtype: 'su_oss_chamado.id_ticket',
      query: String(id),
      oper: '=',
      rp: 100,
    });
    return res.registros
      .filter((l) => Number(l.id_ticket) === id && osEstaAberta(l))
      .map((l) => Number(l.id));
  }

  /** id → nome dos clientes, em lotes de IN — são centenas de atendimentos. */
  private async nomesDosClientes(ids: number[]): Promise<Map<number, string>> {
    const unicos = [...new Set(ids)].filter((id) => id > 0);
    const nomes = new Map<number, string>();
    const LOTE = 300;
    for (let i = 0; i < unicos.length; i += LOTE) {
      const parte = unicos.slice(i, i + LOTE);
      try {
        const res = await this.ixc.list<Record<string, unknown>>('cliente', {
          qtype: 'cliente.id',
          query: '0',
          oper: '>',
          rp: LOTE,
          gridParam: [{ TB: 'cliente.id', OP: 'IN', P: parte.join(',') }],
        });
        for (const c of res.registros) {
          const nome = String(c.razao ?? c.fantasia ?? '').trim();
          if (nome) nomes.set(Number(c.id), nome);
        }
      } catch (e) {
        // Sem o nome, a linha mostra o número do cliente — continua usável.
        this.logger.warn(`Sem nomes de clientes do IXC (${motivo(e)}).`);
      }
    }
    return nomes;
  }

  /** id → nome de um cadastro pequeno (setores, funcionários). */
  private async nomesDe(tabela: string, campos: string[]): Promise<Map<number, string>> {
    try {
      const linhas = await this.ixc.listAll<Record<string, unknown>>(
        tabela,
        { qtype: `${tabela}.id`, query: '0', oper: '>', sortname: `${tabela}.id`, sortorder: 'asc' },
        { pageSize: 500, maxPages: 4 },
      );
      const nomes = new Map<number, string>();
      for (const l of linhas) {
        const nome = campos.map((c) => String(l[c] ?? '').trim()).find(Boolean);
        if (nome) nomes.set(Number(l.id), nome);
      }
      return nomes;
    } catch (e) {
      this.logger.warn(`Sem ${tabela} do IXC (${motivo(e)}).`);
      return new Map();
    }
  }
}
