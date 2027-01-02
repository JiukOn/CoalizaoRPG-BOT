import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import {
  AvisoPerdido,
  buscarAviso,
  DiscordOcupado,
  novoDesafio,
  provaConfere,
  provar,
  type Buscar,
  type Pareamento,
} from '@coalizao/compartilhado/ligacao.ts';
import {
  mensagemDaMesaSchema,
  type Acontecimento,
  type Bilhete,
  type CombateDaMesa,
  type CombateFeito,
  type ComandoDaMesa,
  type EstadoDaMesa,
  type FichaDaMesa,
  type MensagemDoBot,
  type NomesDoCatalogo,
  type OrdemDeCombate,
  type PedidoDeLogin,
  type RespostaDoBot,
  type RespostaDoLogin,
  type SenhaDaCopia,
} from '@coalizao/compartilhado/mensagens.ts';
import WebSocket from 'ws';
import type { Log } from '../core/log.ts';

const CONFERIR_MS = 10_000;
const REPETIR_ENDERECO_MS = 60_000;
const APRESENTAR_MS = 15_000;
const SILENCIO_MS = 45_000;
const PEDIDO_MS = 8_000;
const MAX_MENSAGEM = 256 * 1024;

type Resposta = Bilhete | CombateFeito | SenhaDaCopia;

export type Atender = (m: ComandoDaMesa) => Promise<Omit<RespostaDoBot, 'type' | 'pedido'>>;

export type Entrar = (m: PedidoDeLogin) => Promise<Omit<RespostaDoLogin, 'type' | 'pedido'>>;

export interface OpcoesLigacao {
  mesa: Pareamento;
  log: Log;
  aoRolar(quem: string, texto: string): void;
  aoMudar?(aberta: MesaAberta | null): void;
  aoReceberFicha?(m: FichaDaMesa): void;
  aoMudarCombate?(combate: CombateDaMesa | null): void;
  aoAcontecer?(a: Acontecimento): void;
  aoContar?(texto: string): void;
  atender?: Atender;
  entrar?: Entrar;
  nomes?: NomesDoCatalogo;
  buscar?: Buscar;
  conferirMs?: number;
  enderecoValido?: (endereco: string) => boolean;
}

export interface MesaAberta extends EstadoDaMesa {
  endereco: string;
}

export function enderecoPublico(endereco: string): boolean {
  try {
    const u = new URL(endereco);
    return (
      u.protocol === 'https:' &&
      u.port === '' &&
      u.username === '' &&
      /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname) &&
      !/\.(local|internal|localhost|lan|home|arpa)$/.test(u.hostname)
    );
  } catch {
    return false;
  }
}

export class LigacaoVtt {
  private readonly o: OpcoesLigacao;
  private readonly fim = new AbortController();
  private readonly pedidos = new Map<string, (b: Resposta | null) => void>();
  private ws: WebSocket | null = null;
  private aberta: MesaAberta | null = null;
  private ultimaTentativa = { endereco: '', em: 0 };
  avisoPerdido = false;
  combate: CombateDaMesa | null | undefined;

  constructor(opcoes: OpcoesLigacao) {
    this.o = opcoes;
  }

  get estado(): MesaAberta | null {
    return this.aberta;
  }

  iniciar(): void {
    void this.vigiar();
  }

  parar(): void {
    this.fim.abort();
    this.ws?.terminate();
  }

  async pedirBilhete(personagem: string, conta: string): Promise<Bilhete | null> {
    const r = await this.pedir((pedido) => ({ type: 'bot_entrada', pedido, personagem, conta }));
    return r?.type === 'bot_bilhete' ? r : null;
  }

  async mandarNoCombate(ordem: OrdemDeCombate): Promise<CombateFeito | null> {
    const r = await this.pedir((pedido) => ({ type: 'bot_combate_pedir', pedido, ordem }));
    return r?.type === 'bot_combate_feito' ? r : null;
  }

  async pedirSenhaDaCopia(): Promise<SenhaDaCopia | null> {
    const r = await this.pedir((pedido) => ({ type: 'bot_copia_pedir', pedido }));
    return r?.type === 'bot_copia_senha' ? r : null;
  }

  private pedir(montar: (pedido: string) => MensagemDoBot): Promise<Resposta | null> {
    if (!this.aberta) return Promise.resolve(null);
    const pedido = randomUUID();
    return new Promise((resolver) => {
      const concluir = (b: Resposta | null) => {
        clearTimeout(relogio);
        this.pedidos.delete(pedido);
        resolver(b);
      };
      const relogio = setTimeout(() => {
        concluir(null);
      }, PEDIDO_MS);
      this.pedidos.set(pedido, concluir);
      this.enviar(montar(pedido));
    });
  }

  enviar(m: MensagemDoBot): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private async atender(m: ComandoDaMesa): Promise<void> {
    const resposta = await this.o.atender?.(m);
    if (resposta) this.enviar({ type: 'bot_resposta', pedido: m.pedido, ...resposta });
  }

  private async conferirLogin(m: PedidoDeLogin): Promise<void> {
    const { entrar, log, mesa } = this.o;
    const resposta = await (entrar?.(m) ?? Promise.resolve({ situacao: 'falhou' as const })).catch(
      (erro: unknown) => {
        log.error('falha ao conferir um login da mesa do VTT', { mesa: mesa.mesa, erro });
        return { situacao: 'falhou' as const };
      },
    );
    this.enviar({ type: 'bot_login_feito', pedido: m.pedido, ...resposta });
  }

  private async vigiar(): Promise<void> {
    const { log, mesa } = this.o;
    while (!this.fim.signal.aborted) {
      let pausa = this.o.conferirMs ?? CONFERIR_MS;
      try {
        const endereco = await buscarAviso(mesa, this.o.buscar);
        this.avisoPerdido = false;
        if (endereco && this.podeTentar(endereco)) await this.conectar(endereco);
      } catch (erro) {
        if (erro instanceof AvisoPerdido) {
          this.avisoPerdido = true;
          log.warn('o aviso de uma mesa do VTT foi apagado', { mesa: mesa.mesa });
          return;
        }
        if (erro instanceof DiscordOcupado) pausa = Math.max(pausa, erro.esperaMs);
        log.debug('não consegui ler o aviso da mesa', { mesa: mesa.mesa, erro });
      }
      await esperar(pausa, undefined, { signal: this.fim.signal }).catch(() => undefined);
    }
  }

  private podeTentar(endereco: string): boolean {
    if (this.fim.signal.aborted || !(this.o.enderecoValido ?? enderecoPublico)(endereco)) {
      return false;
    }
    const { endereco: ultimo, em } = this.ultimaTentativa;
    const repetir = this.o.conferirMs ?? REPETIR_ENDERECO_MS;
    if (endereco === ultimo && Date.now() - em < repetir) return false;
    this.ultimaTentativa = { endereco, em: Date.now() };
    return true;
  }

  private conectar(endereco: string): Promise<void> {
    const { log, mesa } = this.o;
    return new Promise((resolver) => {
      const ws = new WebSocket(endereco.replace(/^http/, 'ws'), {
        maxPayload: MAX_MENSAGEM,
        handshakeTimeout: APRESENTAR_MS,
      });
      this.ws = ws;
      const nosso = novoDesafio();
      let conferida = false;
      let relogio = setTimeout(() => {
        ws.terminate();
      }, APRESENTAR_MS);
      const adiarSilencio = () => {
        clearTimeout(relogio);
        relogio = setTimeout(() => {
          ws.terminate();
        }, SILENCIO_MS);
      };

      ws.on('open', () => {
        this.enviar({ type: 'bot_ola', mesa: mesa.mesa, desafio: nosso });
      });
      ws.on('ping', () => {
        if (this.aberta) adiarSilencio();
      });
      ws.on('error', (erro) => {
        log.debug('conexão com a mesa do VTT falhou', { mesa: mesa.mesa, erro });
      });
      ws.on('message', (dados: Buffer) => {
        const m = lerMensagem(dados);
        if (!m) return;
        if (m.type === 'bot_desafio') {
          if (!provaConfere(provar(mesa.chave, 'vtt', nosso, m.desafio), m.prova)) {
            log.warn('uma mesa do VTT não provou quem é', { mesa: mesa.mesa });
            ws.terminate();
            return;
          }
          conferida = true;
          this.enviar({ type: 'bot_prova', prova: provar(mesa.chave, 'bot', m.desafio, nosso) });
          return;
        }
        if (!conferida) return;
        if (m.type === 'bot_mesa') {
          if (!this.aberta) {
            log.info('mesa do VTT ligada', { mesa: mesa.mesa });
            if (this.o.nomes) this.enviar({ type: 'bot_catalogo', ...this.o.nomes });
          }
          const { codigo, mestre, jogadores } = m;
          this.aberta = { endereco, codigo, mestre, jogadores };
          this.o.aoMudar?.(this.aberta);
          adiarSilencio();
        } else if (m.type === 'bot_rolagem') {
          if (this.aberta) this.o.aoRolar(m.quem, m.texto);
        } else if (m.type === 'bot_combate') {
          if (!this.aberta) return;
          this.combate = m.combate;
          this.o.aoMudarCombate?.(m.combate);
        } else if (m.type === 'bot_bilhete' || m.type === 'bot_combate_feito' || m.type === 'bot_copia_senha') {
          this.pedidos.get(m.pedido)?.(m);
        } else if (m.type === 'bot_comando') {
          this.atender(m).catch((erro: unknown) => {
            log.error('falha num comando vindo da mesa do VTT', { mesa: mesa.mesa, erro });
          });
        } else if (m.type === 'bot_login') {
          if (this.aberta) void this.conferirLogin(m);
        } else if (m.type === 'bot_acontecimento') {
          if (this.aberta) this.o.aoAcontecer?.(m);
        } else if (m.type === 'bot_resumo') {
          if (this.aberta) this.o.aoContar?.(m.texto);
        } else if (this.aberta) {
          this.o.aoReceberFicha?.(m);
        }
      });
      ws.on('close', () => {
        clearTimeout(relogio);
        if (this.aberta) {
          log.info('mesa do VTT desligada', { mesa: mesa.mesa });
          this.ultimaTentativa = { endereco: '', em: 0 };
        }
        this.aberta = null;
        this.combate = undefined;
        this.ws = null;
        this.o.aoMudar?.(null);
        for (const concluir of [...this.pedidos.values()]) concluir(null);
        resolver();
      });
    });
  }
}

function lerMensagem(dados: Buffer) {
  try {
    return mensagemDaMesaSchema.safeParse(JSON.parse(dados.toString('utf8'))).data ?? null;
  } catch {
    return null;
  }
}
