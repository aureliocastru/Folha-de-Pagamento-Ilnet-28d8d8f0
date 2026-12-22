import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { IxcClient } from '../ixc/ixc.client';
import { hojeNaData } from '../os/os-ixc';
import {
  OPCOES,
  boletosAPagar,
  comoBuscar,
  dia,
  LIBERAR_MANUALMENTE,
  edicaoDoNaoBloquear,
  enderecoDoContrato,
  lerPdf,
  lerPix,
  lerResposta,
  motivoLimpo,
  mudouSemPedir,
  situacaoDaInternet,
  ultimosPagamentos,
  type Linha,
  type Opcao,
} from './desbloqueio';

const LIMITE_DA_BUSCA = 20;
/** A releitura do contrato depois do pedido: quantas vezes, e a espera entre elas. */
const RELEITURAS = 4;
const ESPERA_MS = 1500;

/** Até quando dá para segurar o bloqueio — protege do ano digitado errado. */
const MAXIMO_DE_DIAS = 180;

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));
const igual = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * O desbloqueio da internet de um cliente, tudo lido do IXC na hora.
 *
 * O pedido vai uma vez só: a escrita que falhou não se repete sozinha. E quem
 * diz que liberou é o contrato relido, não a resposta do botão.
 */
@Injectable()
export class DesbloqueioService {
  private readonly logger = new Logger(DesbloqueioService.name);
  private readonly emAndamento = new Set<number>();
  esperaMs = ESPERA_MS;

  constructor(private readonly ixc: IxcClient) {}

  async buscar(digitado: string) {
    const como = comoBuscar(digitado ?? '');
    if (!como) throw new BadRequestException('Digite ao menos 3 letras do nome, ou o CPF ou CNPJ.');
    const pedir = (campo: string, valor: string, outras: string[] = []) =>
      this.ler(() =>
        this.ixc.list<Linha>('cliente', {
          qtype: `cliente.${campo}`,
          query: valor,
          oper: 'L',
          rp: LIMITE_DA_BUSCA,
          sortname: 'cliente.razao',
          ...(outras.length
            ? { gridParam: outras.map((P) => ({ TB: `cliente.${campo}`, OP: 'L', P })) }
            : {}),
        }),
      );
    const respostas =
      como.campo === 'razao'
        ? [await pedir('razao', como.palavras[0], como.palavras.slice(1))]
        : await Promise.all(como.valores.map((v) => pedir('cnpj_cpf', v)));

    const porId = new Map(respostas.flatMap((r) => r.registros).map((c) => [Number(c.id), c]));
    const linhas = [...porId.values()].slice(0, LIMITE_DA_BUSCA);
    const cidades = await this.cidades(linhas);
    return {
      total: respostas.length > 1 ? Math.max(porId.size, ...respostas.map((r) => r.total)) : respostas[0].total,
      lista: linhas.map((c) => ({
        id: Number(c.id),
        nome: String(c.razao || c.fantasia || `Cliente ${c.id}`),
        documento: String(c.cnpj_cpf ?? ''),
        bairro: String(c.bairro ?? ''),
        cidade: cidades.get(Number(c.cidade)) ?? '',
        ativo: c.ativo !== 'N',
      })),
    };
  }

  async cliente(id: number) {
    const [cliente, contratos, titulos] = await Promise.all([
      this.ler(() => this.ixc.getById<Linha>('cliente', 'cliente.id', id)),
      this.ler(() => this.doCliente('cliente_contrato', id)),
      this.ler(() => this.doCliente('fn_areceber', id)),
    ]);
    if (!cliente) throw new NotFoundException('Cliente não encontrado no IXC.');
    const cidades = await this.cidades([cliente, ...contratos]);
    const enderecos = new Map(
      contratos.map((c) => [Number(c.id), enderecoDoContrato(c, cliente, cidades)]),
    );

    // Só os ativos: contrato cancelado não se desbloqueia.
    const lista = contratos
      .filter((c) => c.status === 'A')
      .map((c) => {
        const situacao = situacaoDaInternet(c.status_internet);
        return {
          id: Number(c.id),
          endereco: enderecos.get(Number(c.id)) ?? '',
          plano: String(c.contrato ?? '') as string | null,
          situacao: String(c.status_internet ?? ''),
          situacaoNome: situacao.nome,
          pode: situacao.pode,
          bloqueioManual: c.status_internet === 'CM',
          confiancaRestrita: c.restricao_auto_desbloqueio === 'S' || c.desbloqueio_confianca === 'N',
          confiancaAtiva: c.desbloqueio_confianca_ativo === 'S',
          ultimaConfianca: dia(c.dt_ult_des_bloq_conf),
          liberadoAte: dia(c.nao_bloquear_ate),
        };
      })
      .sort((a, b) => Number(b.pode) - Number(a.pode) || a.endereco.localeCompare(b.endereco, 'pt-BR'));
    // O plano só aparece quando dois contratos têm o mesmo endereço.
    const repetido = (e: string) => lista.filter((c) => igual(c.endereco) === igual(e)).length > 1;
    const comPlano = lista.map((c) => ({ ...c, plano: repetido(c.endereco) ? c.plano : null }));

    return {
      cliente: {
        id,
        nome: String(cliente.razao || cliente.fantasia || `Cliente ${id}`),
        documento: String(cliente.cnpj_cpf ?? ''),
        alerta: String(cliente.alerta ?? '').trim(),
      },
      contratos: comPlano,
      atendimento: lista.some((c) => c.bloqueioManual) ? await this.atendimentoDePausa(id) : null,
      pagamentos: ultimosPagamentos(titulos),
      boletos: boletosAPagar(titulos, hojeNaData()).map(({ contratoId, ...b }) => ({
        ...b,
        endereco: (contratoId && enderecos.get(contratoId)) || null,
      })),
    };
  }

  /** O boleto pedido, relido — só dos que a tela oferece para aquele cliente. */
  private async boletoOferecido(clienteId: number, tituloId: number) {
    const titulos = await this.ler(() => this.doCliente('fn_areceber', clienteId));
    const boleto = boletosAPagar(titulos, hojeNaData()).find((b) => b.id === tituloId);
    if (!boleto) {
      throw new ConflictException('Este boleto já não está em aberto no IXC. Atualize a tela.');
    }
    return boleto;
  }

  /**
   * A segunda via do boleto, em PDF, como o IXC a imprime: sem recalcular juros
   * nem mexer no vencimento (`atualiza_boleto` N).
   */
  async pdf(clienteId: number, tituloId: number): Promise<{ nome: string; conteudo: Buffer }> {
    const boleto = await this.boletoOferecido(clienteId, tituloId);
    const { conteudo } = await this.ler(() =>
      this.ixc.baixar(
        'get_boleto',
        {
          boletos: String(tituloId),
          juro: 'N',
          multa: 'N',
          atualiza_boleto: 'N',
          tipo_boleto: 'arquivo',
          base64: 'S',
          layout_impressao: '',
        },
        'get',
      ),
    );
    const pdf = lerPdf(conteudo);
    if (!pdf) {
      const { texto } = lerResposta(conteudo.toString('latin1'));
      throw new BadGatewayException(`O IXC não gerou o PDF deste boleto${texto ? `: ${texto}` : '.'}`);
    }
    return { nome: `boleto-${boleto.vencimento.split('-').reverse().join('-')}.pdf`, conteudo: pdf };
  }

  /** O copia e cola do boleto. */
  async pix(clienteId: number, tituloId: number, quem: string) {
    const boleto = await this.boletoOferecido(clienteId, tituloId);
    let resposta: unknown;
    try {
      resposta = await this.ixc.action(
        'get_pix',
        { id_areceber: String(tituloId), retornar_qrcode: 'S' },
        { ixcsoft: 'listar' },
      );
    } catch (e) {
      throw new BadGatewayException(`Não deu para pegar o Pix: ${motivoLimpo(mensagem(e))}`);
    }
    const pix = lerPix(resposta);
    if (!pix) throw new BadGatewayException('O IXC não devolveu o código Pix deste boleto.');
    this.logger.log(`Pix do título ${tituloId} (cliente ${clienteId}) copiado por ${quem}.`);
    return { codigo: pix.codigo, valor: pix.valor ?? boleto.valor };
  }

  async desbloquear(
    clienteId: number,
    contratoId: number,
    pedido: { opcao: Opcao; ciente?: boolean },
    quem: string,
  ): Promise<{ liberadoAte: string | null }> {
    return this.umPorVez(contratoId, () =>
      this.pedirAoIxc(clienteId, contratoId, OPCOES[pedido.opcao], pedido.ciente, quem),
    );
  }

  /**
   * O "Não bloquear até" do contrato. O bloqueado é liberado antes, pelo
   * "Liberar manualmente": a data sozinha não religa a internet, e este é o
   * que vale mesmo com o de confiança e o temporário já usados.
   */
  async naoBloquearAte(
    clienteId: number,
    contratoId: number,
    pedido: { ate: string; ciente?: boolean },
    quem: string,
  ): Promise<{ liberadoAte: string | null; liberou: boolean }> {
    const hoje = hojeNaData();
    const dias = dia(pedido.ate) ? (Date.parse(pedido.ate) - Date.parse(hoje)) / 86_400_000 : NaN;
    if (!(dias >= 0 && dias <= MAXIMO_DE_DIAS)) {
      throw new BadRequestException(`Escolha uma data de hoje até ${MAXIMO_DE_DIAS} dias à frente.`);
    }
    return this.umPorVez(contratoId, async () => {
      const antes = await this.contratoDoCliente(clienteId, contratoId);
      const liberou = situacaoDaInternet(antes.status_internet).pode;
      if (!liberou && antes.status_internet !== 'A') {
        throw new ConflictException(`${situacaoDaInternet(antes.status_internet).nome}: resolva no IXC.`);
      }
      if (liberou) {
        await this.pedirAoIxc(clienteId, contratoId, LIBERAR_MANUALMENTE, pedido.ciente, quem);
      }
      try {
        await this.gravarNaoBloquear(clienteId, contratoId, pedido.ate, quem);
      } catch (e) {
        throw liberou
          ? new ConflictException(`A internet foi liberada, mas a data não foi gravada. ${mensagem(e)}`)
          : e;
      }
      return { liberadoAte: pedido.ate, liberou };
    });
  }

  private async gravarNaoBloquear(clienteId: number, contratoId: number, ate: string, quem: string) {
    const registro = `Não bloquear até ${ate} — contrato ${contratoId}, cliente ${clienteId}, por ${quem}`;
    // Relido agora: o PUT devolve o contrato inteiro, e a liberação acabou de mudá-lo.
    const antes = await this.contratoDoCliente(clienteId, contratoId);
    this.logger.log(`${registro}: enviando (estava ${dia(antes.nao_bloquear_ate) ?? 'vazio'}).`);
    let doIxc = '';
    try {
      const r = await this.ixc.update('cliente_contrato', contratoId, edicaoDoNaoBloquear(antes, ate));
      const lida = lerResposta(r);
      doIxc = lida.texto;
      this.logger.log(`${registro}: resposta do IXC: ${JSON.stringify(r).slice(0, 600)}`);
    } catch (e) {
      doIxc = motivoLimpo(mensagem(e));
      this.logger.warn(`${registro}: ${doIxc}`);
    }
    const depois = await this.ler(() => this.contratoDoCliente(clienteId, contratoId));
    const mudou = mudouSemPedir(antes, depois);
    if (mudou.length > 0) {
      // O contrato de antes fica no log: é com ele que se conserta.
      this.logger.error(`${registro}: MUDOU ${mudou.join(', ')}. Antes: ${JSON.stringify(antes)}`);
      throw new ConflictException(
        `O IXC mudou outros campos do contrato (${mudou.join(', ')}). Confira o contrato no IXC.`,
      );
    }
    if (dia(depois.nao_bloquear_ate) !== ate) {
      this.logger.warn(`${registro}: não gravou (${doIxc}).`);
      throw new ConflictException(`O IXC não gravou a data.${doIxc ? ` Resposta: ${doIxc}` : ''}`);
    }
    this.logger.log(`${registro}: gravado.`);
  }

  /** O contrato, relido — ativo e daquele cliente, ou não se mexe nele. */
  private async contratoDoCliente(clienteId: number, contratoId: number): Promise<Linha> {
    const c = await this.ler(() =>
      this.ixc.getById<Linha>('cliente_contrato', 'cliente_contrato.id', contratoId),
    );
    if (!c || Number(c.id_cliente) !== clienteId) {
      throw new ForbiddenException('Este contrato não é deste cliente.');
    }
    if (c.status !== 'A') throw new ConflictException('Este contrato não está ativo no IXC.');
    return c;
  }

  /** Dois cliques, ou duas pessoas no mesmo contrato: só o primeiro vai ao IXC. */
  private async umPorVez<T>(contratoId: number, fazer: () => Promise<T>): Promise<T> {
    if (this.emAndamento.has(contratoId)) {
      throw new ConflictException('Já há um pedido deste contrato em andamento. Aguarde.');
    }
    this.emAndamento.add(contratoId);
    try {
      return await fazer();
    } finally {
      this.emAndamento.delete(contratoId);
    }
  }

  private async pedirAoIxc(
    clienteId: number,
    contratoId: number,
    opcao: (typeof OPCOES)[Opcao],
    ciente: boolean | undefined,
    quem: string,
  ) {
    const contrato = () => this.ixc.getById<Linha>('cliente_contrato', 'cliente_contrato.id', contratoId);
    const antes = await this.contratoDoCliente(clienteId, contratoId);
    const situacao = situacaoDaInternet(antes.status_internet);
    if (!situacao.pode) {
      throw new ConflictException(
        antes.status_internet === 'A'
          ? 'A internet deste contrato já está ativa no IXC. Nada foi enviado.'
          : `${situacao.nome}: não é bloqueio por falta de pagamento. Resolva no IXC.`,
      );
    }
    if (antes.status_internet === 'CM' && ciente !== true) {
      throw new ConflictException(
        'O bloqueio é manual e pode ser uma pausa pedida pelo cliente. Confirme que é para liberar mesmo assim.',
      );
    }

    const registro = `${opcao.nome} — contrato ${contratoId}, cliente ${clienteId}, por ${quem}`;
    this.logger.log(`${registro}: enviando (estava ${String(antes.status_internet)}).`);

    let doIxc = '';
    try {
      const r = await this.ixc.action(opcao.recurso, opcao.corpo(contratoId));
      const lida = lerResposta(r);
      doIxc = lida.texto;
      this.logger.log(`${registro}: resposta do IXC: ${JSON.stringify(r).slice(0, 600)}`);
      if (lida.erro) throw new Error(`IXC (/${opcao.recurso}): ${lida.texto || 'sem motivo'}`);
    } catch (e) {
      doIxc = motivoLimpo(mensagem(e));
      // Recusa do IXC: nada mudou, e o motivo é dele. A queda de conexão segue
      // adiante: o pedido pode ter chegado, e quem diz é o contrato.
      if (/^IXC \(/.test(mensagem(e))) {
        this.logger.warn(`${registro}: recusado (${doIxc}).`);
        throw new ConflictException(`O IXC recusou: ${doIxc}`);
      }
    }

    let depois: Linha | null = null;
    for (let i = 0; i < RELEITURAS; i++) {
      if (i > 0) await esperar(this.esperaMs);
      depois = (await contrato().catch(() => null)) ?? depois;
      if (depois?.status_internet === 'A') break;
    }
    if (!depois) {
      this.logger.warn(`${registro}: sem confirmação (${doIxc}).`);
      throw new ConflictException(
        'O pedido foi enviado, mas o IXC não respondeu para confirmar. Confira o contrato no IXC antes de tentar de novo.',
      );
    }
    if (depois.status_internet !== 'A') {
      this.logger.warn(`${registro}: continua ${String(depois.status_internet)} (${doIxc}).`);
      throw new ConflictException(
        `O contrato continua bloqueado no IXC.${doIxc ? ` Resposta: ${doIxc}` : ''}`,
      );
    }
    const liberadoAte = dia(depois.nao_bloquear_ate);
    this.logger.log(`${registro}: liberado${liberadoAte ? ` até ${liberadoAte}` : ''}.`);
    return { liberadoAte };
  }

  private doCliente(tabela: string, clienteId: number): Promise<Linha[]> {
    return this.ixc.listAll<Linha>(
      tabela,
      {
        qtype: `${tabela}.id_cliente`,
        query: String(clienteId),
        oper: '=',
        sortname: `${tabela}.id`,
        sortorder: 'desc',
      },
      { pageSize: 1000, maxPages: 5 },
    );
  }

  /** Bloqueio manual pode ser pausa pedida pelo cliente: o atendimento diz. */
  private async atendimentoDePausa(clienteId: number) {
    try {
      const res = await this.ler(() =>
        this.ixc.list<Linha>('su_ticket', {
          qtype: 'su_ticket.id_cliente',
          query: String(clienteId),
          rp: 30,
          sortname: 'su_ticket.id',
          sortorder: 'desc',
        }),
      );
      const t = res.registros.find((x) =>
        /pausa|suspen|acordo/i.test(`${String(x.titulo ?? '')} ${String(x.menssagem ?? '')}`),
      );
      if (!t) return null;
      return {
        data: dia(t.data_criacao),
        texto: [motivoLimpo(t.titulo), motivoLimpo(t.menssagem)].filter(Boolean).join(': ').slice(0, 300),
      };
    } catch {
      return { data: null, texto: null };
    }
  }

  private async cidades(linhas: Linha[]): Promise<Map<number, string>> {
    const ids = [...new Set(linhas.map((l) => Number(l.cidade)))].filter((n) => n > 0);
    if (ids.length === 0) return new Map();
    try {
      const res = await this.ixc.list<Linha>('cidade', {
        qtype: 'cidade.id',
        query: '0',
        oper: '>',
        rp: ids.length,
        gridParam: [{ TB: 'cidade.id', OP: 'IN', P: ids.join(',') }],
      });
      return new Map(res.registros.map((c) => [Number(c.id), String(c.nome ?? '')]));
    } catch (e) {
      // Sem o nome da cidade, a rua e o bairro ainda dizem qual é o contrato.
      this.logger.warn(`Sem cidades do IXC (${mensagem(e)}).`);
      return new Map();
    }
  }

  /** A conexão com o IXC às vezes cai no meio. Só leitura passa por aqui. */
  private async ler<T>(fazer: () => Promise<T>): Promise<T> {
    try {
      return await fazer();
    } catch {
      await esperar(Math.min(400, this.esperaMs));
      return fazer();
    }
  }
}
