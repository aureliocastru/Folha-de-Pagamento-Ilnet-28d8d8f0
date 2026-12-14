import {
  BadRequestException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ModoAssinatura, ReciboDeIndicacao } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import type { AssinarDto } from '../assinaturas/dto/assinatura.dto';
import { ConfigFinanceiraService } from '../financeiro/config-financeira.service';
import { FornecedorService } from '../financeiro/fornecedor.service';
import { PrismaService } from '../prisma/prisma.service';

/** Quanto tempo o link fica de pé sem ninguém assinar. */
export const VALIDADE_DIAS = 7;

/** A categoria é a de indicação? Pelo nome, sem acento, ou pela mãe. */
export function ehIndicacao(nomes: Array<string | null | undefined>): boolean {
  return nomes.some((n) => !!n && semAcento(n).includes('indicac'));
}

/** "por Pix", "por boleto"… a partir do tipo de pagamento do título. */
export function comoRecebeu(tipo: string | null | undefined): string | null {
  const t = semAcento(tipo ?? '');
  if (!t) return null;
  if (t.includes('pix')) return 'por Pix';
  if (t.includes('boleto')) return 'por boleto';
  if (t.includes('transfer') || t.includes('ted') || t.includes('doc'))
    return 'por transferência bancária';
  if (t.includes('dinheiro') || t.includes('especie')) return 'em dinheiro';
  return `por ${tipo!.trim()}`;
}

/** O que o recibo diz: a observação da conta, com "indicação" na frente. */
export function descricaoDaIndicacao(observacao: string | null | undefined): string {
  const o = (observacao ?? '').trim().replace(/\s+/g, ' ');
  if (!o) return 'indicação de cliente';
  return ehIndicacao([o]) ? o : `indicação de cliente — ${o}`;
}

/** O recibo como a página pública o mostra. */
export interface ReciboDeIndicacaoPublico {
  tipo: 'INDICACAO';
  quemPaga: { nome: string; cnpj: string | null };
  quemRecebe: { nome: string; cpfCnpj: string | null };
  valor: string;
  descricao: string;
  detalhamento: string | null;
  data: Date;
  comoRecebeu: string | null;
  assinado: boolean;
  recoletando: boolean;
  assinadoEm: Date | null;
  assinaturaPng: string | null;
  modo: ModoAssinatura;
}

@Injectable()
export class IndicacoesService {
  private readonly logger = new Logger(IndicacoesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigFinanceiraService,
    private readonly fornecedores: FornecedorService,
  ) {}

  /**
   * Chamado ao lançar a conta: com a categoria de indicação, o recibo nasce
   * junto — é ele que faz a indicação contar como venda, mesmo que ninguém
   * abra o link. Qualquer falha aqui não desfaz a conta, que já está no IXC.
   */
  async noLancamento(
    categoriaId: string | null | undefined,
    idFnApagar: number | null | undefined,
    usuarioId?: string,
    dataPagamento?: string | null,
  ): Promise<ReciboDeIndicacao | null> {
    if (!categoriaId || !idFnApagar) return null;
    if (!(await this.categoriaEhIndicacao(categoriaId))) return null;
    try {
      return await this.gerarLink(idFnApagar, usuarioId, false, dataPagamento);
    } catch (err) {
      this.logger.warn(
        `Título ${idFnApagar}: conta de indicação lançada, mas o recibo não ` +
          `nasceu: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  async categoriaEhIndicacao(categoriaId: string): Promise<boolean> {
    const c = await this.prisma.categoriaDespesa.findUnique({
      where: { id: categoriaId },
      select: { nome: true, pai: { select: { nome: true } } },
    });
    return !!c && ehIndicacao([c.nome, c.pai?.nome]);
  }

  /**
   * Abre (ou reabre) o link do recibo de um título.
   *
   * Sem recibo, cria. Com recibo ainda não assinado, sorteia outro token e
   * estica o prazo — o "perdi o link". Assinado, só com `substituir`: aí a
   * assinatura velha sai e o link novo espera a outra.
   */
  async gerarLink(
    idFnApagar: number,
    usuarioId?: string,
    substituir = false,
    dataPagamento?: string | null,
  ): Promise<ReciboDeIndicacao> {
    const existente = await this.prisma.reciboDeIndicacao.findUnique({
      where: { idFnApagar },
    });
    if (existente?.assinadoEm && !substituir) {
      throw new BadRequestException(
        'Este recibo já foi assinado. Para coletar de novo, confirme que quer ' +
          'substituir a assinatura atual.',
      );
    }

    const conta = await this.prisma.contaPagar.findFirst({
      where: { idFnApagarIxc: idFnApagar },
      orderBy: { createdAt: 'desc' },
    });
    if (!conta) {
      throw new NotFoundException(
        `O título ${idFnApagar} não foi lançado por aqui — o recibo precisa ` +
          'da conta lançada no sistema.',
      );
    }

    const cfg = await this.config.obter();
    const fornecedor = conta.idFornecedorIxc
      ? await this.fornecedores
          .buscarNoIxcPorId(conta.idFornecedorIxc)
          .catch(() => null)
      : null;

    const data = conta.pagoEm
      ? conta.pagoEm
      : dataPagamento
        ? new Date(`${dataPagamento.slice(0, 10)}T12:00:00Z`)
        : conta.dataVencimento;

    const retrato = {
      contaPagarId: conta.id,
      valor: conta.valor,
      descricao: descricaoDaIndicacao(conta.observacao),
      data,
      comoRecebeu: comoRecebeu(conta.tipoPagamentoIxc ?? cfg.tipoPagamentoPadrao),
      nomeRecebedor: fornecedor?.nome ?? conta.beneficiarioNome,
      cpfAssinante: fornecedor?.cpfCnpj ?? null,
      empresaNome: cfg.empresaNome.trim() || 'ILNET',
      empresaCnpj: cfg.empresaCnpj.trim() || null,
    };
    const link = {
      token: novoToken(),
      expiraEm: daquiADias(VALIDADE_DIAS),
      criadoPor: usuarioId ?? null,
    };

    if (!existente) {
      return this.prisma.reciboDeIndicacao.create({
        data: { idFnApagar, ...retrato, ...link },
      });
    }
    return this.prisma.reciboDeIndicacao.update({
      where: { id: existente.id },
      data: {
        ...retrato,
        ...link,
        ...(existente.assinadoEm
          ? {
              assinadoEm: null,
              assinaturaPng: null,
              nomeAssinante: null,
              ip: null,
              userAgent: null,
            }
          : {}),
      },
    });
  }

  doTitulo(idFnApagar: number): Promise<ReciboDeIndicacao | null> {
    return this.prisma.reciboDeIndicacao.findUnique({ where: { idFnApagar } });
  }

  /** Quantas vendas a indicação trouxe. */
  async mudarVendas(idFnApagar: number, vendas: number) {
    const r = await this.doTitulo(idFnApagar);
    if (!r) throw new NotFoundException('Este título não tem recibo de indicação.');
    return this.prisma.reciboDeIndicacao.update({
      where: { id: r.id },
      data: { vendas },
    });
  }

  async abrirPorToken(token: string): Promise<ReciboDeIndicacaoPublico> {
    const r = await this.buscarPorToken(token);
    if (!r.assinadoEm && r.expiraEm < new Date()) {
      throw new GoneException('Este link venceu. Peça um novo a quem fez o pagamento.');
    }
    return paraPublico(r);
  }

  async assinar(
    token: string,
    dto: AssinarDto,
    origem: { ip?: string; userAgent?: string },
  ): Promise<ReciboDeIndicacaoPublico> {
    const r = await this.buscarPorToken(token);
    if (r.assinadoEm) throw new BadRequestException('Este recibo já foi assinado.');
    if (r.expiraEm < new Date()) {
      throw new GoneException('Este link venceu. Peça um novo a quem fez o pagamento.');
    }
    const assinado = await this.prisma.reciboDeIndicacao.update({
      where: { id: r.id },
      data: {
        assinaturaPng: dto.assinatura,
        assinadoEm: new Date(),
        modo: dto.modo ?? ModoAssinatura.DESENHADA,
        nomeAssinante: dto.nome?.trim() || r.nomeRecebedor,
        ip: origem.ip?.slice(0, 60) ?? null,
        userAgent: origem.userAgent?.slice(0, 300) ?? null,
      },
    });
    this.logger.log(`Indicação do título ${r.idFnApagar} assinada por quem recebeu.`);
    return paraPublico(assinado);
  }

  async paraRecibo(idFnApagar: number): Promise<ReciboDeIndicacao> {
    const r = await this.doTitulo(idFnApagar);
    if (!r) throw new NotFoundException('Este título não tem recibo de indicação.');
    if (!r.assinadoEm || !r.assinaturaPng) {
      throw new BadRequestException('Este recibo ainda não foi assinado — não há o que imprimir.');
    }
    return r;
  }

  private async buscarPorToken(token: string) {
    const r = await this.prisma.reciboDeIndicacao.findUnique({ where: { token } });
    if (!r) {
      throw new NotFoundException(
        'Link de assinatura não encontrado. Ele pode ter sido substituído por um novo.',
      );
    }
    return r;
  }
}

function paraPublico(r: ReciboDeIndicacao): ReciboDeIndicacaoPublico {
  return {
    tipo: 'INDICACAO',
    quemPaga: { nome: r.empresaNome, cnpj: r.empresaCnpj },
    quemRecebe: { nome: r.nomeAssinante ?? r.nomeRecebedor, cpfCnpj: r.cpfAssinante },
    valor: r.valor.toString(),
    descricao: r.descricao,
    detalhamento:
      r.vendas > 1 ? `${r.vendas} clientes indicados` : null,
    data: r.data,
    comoRecebeu: r.comoRecebeu,
    assinado: r.assinadoEm !== null,
    recoletando: false,
    assinadoEm: r.assinadoEm,
    assinaturaPng: r.assinaturaPng,
    modo: r.modo,
  };
}

function semAcento(t: string): string {
  return t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function novoToken(): string {
  return randomBytes(32).toString('base64url');
}

function daquiADias(dias: number): Date {
  return new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
}
