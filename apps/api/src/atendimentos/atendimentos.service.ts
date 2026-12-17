import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { IxcClient } from '../ixc/ixc.client';
import {
  NOME_DA_SITUACAO,
  SITUACOES_ABERTAS,
  dataValida,
  interacaoQueSoluciona,
  lerAtendimento,
  type AtendimentoAberto,
  type SituacaoAberta,
} from './atendimentos';
import { OsDoIxcService } from '../os/os-do-ixc.service';

/** Quantos atendimentos um pedido de solucionar leva. A tela manda em lotes. */
export const LOTE_MAXIMO = 50;
/** Quantos PUTs vão ao IXC ao mesmo tempo. */
const EM_PARALELO = 4;

export interface AtendimentoNaTela extends AtendimentoAberto {
  situacaoNome: string;
  cliente: string;
  assunto: string;
  setor: string;
  responsavel: string;
}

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

  constructor(
    private readonly ixc: IxcClient,
    private readonly osDoIxc: OsDoIxcService,
  ) {}

  /** Os atendimentos abertos nas situações pedidas, do mais antigo ao mais novo. */
  async abertos(situacoes: SituacaoAberta[], ate?: string): Promise<AtendimentoNaTela[]> {
    const pedidas = situacoes.filter((s) => SITUACOES_ABERTAS.includes(s));
    if (pedidas.length === 0) throw new BadRequestException('Escolha ao menos uma situação.');
    if (ate !== undefined && !dataValida(ate)) throw new BadRequestException('Data inválida.');

    // Uma consulta por situação, com a situação no `qtype` — o filtro que o
    // IXC desta base respeita; a data vai no `grid_param`, como nos Pagamentos.
    const grid = ate ? [{ TB: 'su_ticket.data_criacao', OP: '<=', P: `${ate} 23:59:59` }] : undefined;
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
    const lista = linhas
      .map(lerAtendimento)
      .filter((a): a is AtendimentoAberto => !!a && pedidas.includes(a.situacao as SituacaoAberta))
      .filter((a) => !ate || a.abertoEm.slice(0, 10) <= ate)
      .sort((a, b) => a.abertoEm.localeCompare(b.abertoEm) || a.id - b.id);

    const [clientes, assuntos, setores, responsaveis] = await Promise.all([
      this.nomesDosClientes(lista.map((a) => a.clienteId)),
      this.osDoIxc.nomesDosAssuntos(),
      this.nomesDe('su_ticket_setor', ['setor']),
      this.nomesDe('funcionarios', ['funcionario']),
    ]);

    return lista.map((a) => ({
      ...a,
      situacaoNome: NOME_DA_SITUACAO[a.situacao] ?? a.situacao,
      cliente: clientes.get(a.clienteId) ?? (a.clienteId ? `Cliente ${a.clienteId}` : ''),
      assunto: assuntos.get(a.assuntoId) ?? '',
      setor: setores.get(a.setorId) ?? '',
      responsavel: responsaveis.get(a.responsavelId) ?? '',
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
    return res.registros.map((l) => ({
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
   * Marca como Solucionado, um por um, com a interação que a tela do IXC grava.
   * Cada atendimento é relido antes (para não mexer no que já fecharam) e
   * depois (o IXC responde "ok" mesmo quando não grava): só conta como feito o
   * que voltou como S.
   */
  async solucionar(ids: number[]): Promise<ResultadoDoSolucionar[]> {
    const unicos = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0);
    if (unicos.length === 0) throw new BadRequestException('Nenhum atendimento escolhido.');
    if (unicos.length > LOTE_MAXIMO) {
      throw new BadRequestException(`No máximo ${LOTE_MAXIMO} por vez.`);
    }

    const resultados: ResultadoDoSolucionar[] = [];
    for (let i = 0; i < unicos.length; i += EM_PARALELO) {
      const lote = unicos.slice(i, i + EM_PARALELO);
      resultados.push(...(await Promise.all(lote.map((id) => this.solucionarUm(id)))));
    }
    return resultados;
  }

  private async solucionarUm(id: number): Promise<ResultadoDoSolucionar> {
    try {
      const linha = await this.ixc.getById<Record<string, unknown>>('su_ticket', 'su_ticket.id', id);
      if (!linha) return { id, ok: false, motivo: 'não achado no IXC' };
      const antes = String(linha.su_status ?? '');
      if (antes === 'S') return { id, ok: true, motivo: 'já estava solucionado' };
      if (!SITUACOES_ABERTAS.includes(antes as SituacaoAberta)) {
        return { id, ok: false, motivo: `está ${NOME_DA_SITUACAO[antes] ?? antes}` };
      }

      await this.ixc.create('su_mensagens', interacaoQueSoluciona(linha));

      const depois = await this.ixc.getById<Record<string, unknown>>('su_ticket', 'su_ticket.id', id);
      const agora = String(depois?.su_status ?? '');
      if (agora !== 'S') {
        this.logger.warn(`Atendimento ${id}: IXC aceitou e continuou ${agora || 'sem situação'}.`);
        return { id, ok: false, motivo: `o IXC não gravou (continua ${NOME_DA_SITUACAO[agora] ?? agora})` };
      }
      this.logger.log(`Atendimento ${id} solucionado (era ${antes}).`);
      return { id, ok: true };
    } catch (e) {
      return { id, ok: false, motivo: motivo(e) };
    }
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
