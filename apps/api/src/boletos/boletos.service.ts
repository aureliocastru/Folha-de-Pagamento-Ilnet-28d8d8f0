import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigFinanceiraService } from '../financeiro/config-financeira.service';
import { CaixaService } from '../ixc/caixa.service';
import { IxcClient } from '../ixc/ixc.client';
import {
  BoletoAvulso,
  FORMAS_RECEBIMENTO,
  FormatoValor,
  RECEITAS_DIVERSAS,
  buildBaixaBoletoPayload,
  buildBoletoAvulsoPayload,
  diaParaDate,
  mapBoletoAvulso,
} from './boletos.ixc';

const TABELA = 'fn_areceber';
const BAIXA = 'fn_areceber_recebimentos_baixas_novo';

/** Hoje em "AAAA-MM-DD", no fuso da empresa. */
function hoje(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const mesmoValor = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Boletos avulsos: o título que a empresa emite no cliente "Receitas
 * Diversas" do IXC, e a baixa dele quando o dinheiro entra.
 *
 * É o mesmo que se faz no financeiro do cliente lá — gerar o título na
 * carteira 12 e, pago, apertar "Receber" —, sem abrir o IXC.
 */
@Injectable()
export class BoletosService {
  private readonly logger = new Logger(BoletosService.name);

  constructor(
    private readonly ixc: IxcClient,
    private readonly caixa: CaixaService,
    private readonly config: ConfigFinanceiraService,
  ) {}

  /** Os títulos de Receitas Diversas, do mais novo para o mais velho. */
  async listar(limite = 150): Promise<{ boletos: BoletoAvulso[]; formas: Record<string, string> }> {
    const res = await this.ixc.list<Record<string, unknown>>(TABELA, {
      qtype: `${TABELA}.id_cliente`,
      query: String(RECEITAS_DIVERSAS.clienteId),
      oper: '=',
      rp: limite,
      sortname: `${TABELA}.id`,
      sortorder: 'desc',
    });
    const boletos = res.registros
      .map(mapBoletoAvulso)
      .filter((b): b is BoletoAvulso => b !== null);
    return { boletos, formas: FORMAS_RECEBIMENTO };
  }

  /** As contas do IXC onde o dinheiro pode entrar: caixas e bancos. */
  async listarContas() {
    const cfg = await this.config.obter();
    const { caixas } = await this.caixa.listarCaixas(cfg.caixaTabelaContas);
    return { contas: caixas };
  }

  private async ler(id: number): Promise<BoletoAvulso | null> {
    const raw = await this.ixc.getById<Record<string, unknown>>(TABELA, `${TABELA}.id`, id);
    if (!raw) return null;
    if (Number(raw.id_cliente) !== RECEITAS_DIVERSAS.clienteId) return null;
    return mapBoletoAvulso(raw);
  }

  /**
   * Gera o título no IXC e devolve ele lido de volta de lá.
   *
   * O valor é conferido depois de criado: o formato que o `fn_areceber`
   * aceita para dinheiro não tem exemplo nesta base, e um "32.00" lido como
   * 3200 seria um boleto de valor errado na mão do cliente. Não bateu, o
   * título é apagado na hora e vai de novo com vírgula; não bateu de novo,
   * apaga e recusa — nada torto fica no IXC.
   */
  async gerar(dados: { valor: number; vencimento?: string; descricao: string }): Promise<BoletoAvulso> {
    const valor = Math.round(dados.valor * 100) / 100;
    if (!(valor > 0)) throw new BadRequestException('O valor precisa ser maior que zero.');
    const descricao = dados.descricao.trim();
    if (!descricao) throw new BadRequestException('Diga do que é o boleto.');
    const emissao = hoje();
    const vencimento = dados.vencimento || emissao;
    if (vencimento < emissao) {
      throw new BadRequestException('O vencimento não pode ser antes de hoje.');
    }

    let ultimoLido: number | null = null;
    for (const formato of ['ponto', 'virgula'] as FormatoValor[]) {
      const corpo = buildBoletoAvulsoPayload(
        { valor, descricao, emissao: diaParaDate(emissao), vencimento: diaParaDate(vencimento) },
        formato,
      );
      const { id, raw } = await this.ixc.create(TABELA, corpo);
      if (!id) {
        throw new ServiceUnavailableException(
          `O IXC não devolveu o número do título criado: ${JSON.stringify(raw).slice(0, 200)}`,
        );
      }
      const lido = await this.ler(id);
      if (lido && mesmoValor(lido.valor, valor)) {
        this.logger.log(`Boleto avulso #${id} gerado: R$ ${valor.toFixed(2)} venc. ${vencimento} (${formato})`);
        return lido;
      }
      ultimoLido = lido?.valor ?? null;
      this.logger.warn(
        `Título #${id} nasceu com valor ${ultimoLido} em vez de ${valor} (${formato}) — apagando`,
      );
      await this.ixc.remove(TABELA, id);
    }
    throw new ServiceUnavailableException(
      `O IXC gravou o título com valor diferente (${ultimoLido ?? '?'}) do pedido (${valor.toFixed(2)}). ` +
        'Nada ficou lá: o título errado foi apagado. Gere este pela tela do IXC.',
    );
  }

  /** O "Receber" do financeiro do cliente: dá baixa no título no IXC. */
  async receber(
    id: number,
    dados: { contaId: number; data?: string; tipo?: string; valor?: number },
    quem?: string,
  ): Promise<BoletoAvulso> {
    const titulo = await this.ler(id);
    if (!titulo) throw new BadRequestException(`O título ${id} não é de Receitas Diversas.`);
    if (titulo.status !== 'A' && titulo.status !== 'P') {
      throw new BadRequestException(`O título ${id} já não está em aberto no IXC.`);
    }
    const tipo = dados.tipo || 'T';
    if (!FORMAS_RECEBIMENTO[tipo]) throw new BadRequestException('Forma de recebimento inválida.');

    const cfg = await this.config.obter();
    const { caixas } = await this.caixa.listarCaixas(cfg.caixaTabelaContas);
    const conta = caixas.find((c) => c.id === dados.contaId);
    if (!conta) throw new BadRequestException('A conta escolhida não existe no IXC.');
    if (conta.razaoId === null) {
      throw new BadRequestException(`A conta "${conta.nome}" não tem planejamento no IXC.`);
    }

    const valorTitulo = titulo.valorAberto > 0 ? titulo.valorAberto : titulo.valor;
    const valorRecebido = dados.valor && dados.valor > 0 ? dados.valor : valorTitulo;
    const data = dados.data || titulo.vencimento || hoje();

    const corpo = buildBaixaBoletoPayload({
      idReceber: id,
      contaId: conta.id,
      planejamentoId: conta.razaoId,
      tipo,
      data: diaParaDate(data),
      valorTitulo,
      valorRecebido,
      historico: `Rec. ${titulo.descricao || 'Receitas Diversas'}${quem ? ` - ${quem}` : ''}`,
    });
    await this.ixc.action(BAIXA, corpo);

    const depois = await this.ler(id);
    if (!depois) throw new ServiceUnavailableException('O IXC aceitou a baixa, mas o título não foi relido.');
    this.logger.log(
      `Boleto avulso #${id} recebido: R$ ${valorRecebido.toFixed(2)} em ${conta.nome} (${data}) — status ${depois.status}`,
    );
    return depois;
  }
}
