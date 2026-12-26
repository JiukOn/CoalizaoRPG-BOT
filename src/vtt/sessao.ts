import { setTimeout as esperar } from 'node:timers/promises';
import {
  apagarDoCanal,
  DiscordOcupado,
  AvisoPerdido,
  escreverNoCanal,
  trocarNoCanal,
  type Buscar,
} from '@coalizao/compartilhado/ligacao.ts';
import type { Acontecimento, CombateDaMesa } from '@coalizao/compartilhado/mensagens.ts';
import type { Log } from '../core/log.ts';
import type { MesaVtt } from '../storage/mesasVtt.ts';
import type { AcontecimentoVtt, SessoesVtt, SessaoVtt } from '../storage/sessoesVtt.ts';
import type { MesaAberta } from './ligacao.ts';

const FECHAR_MS = 10 * 60_000;
const MARCAR_MS = 60_000;
const TENTATIVAS = 3;
const REPETIR_MS = 5_000;

export interface DesenhoDaSessao {
  aviso(mesa: MesaVtt): object;
  fim(
    mesa: MesaVtt,
    sessao: SessaoVtt,
    o: { rolagens: number; acontecimentos: AcontecimentoVtt[] },
  ): object;
  historia(mesa: MesaVtt, sessao: SessaoVtt, texto: string): object;
  acontecimento(a: Acontecimento): string;
}

interface Opcoes {
  mesa: MesaVtt;
  sessoes: SessoesVtt;
  desenho: DesenhoDaSessao;
  escrever(texto: string): void;
  log: Log;
  buscar?: Buscar;
  fecharMs?: number;
}

export class SessaoDaMesa {
  private readonly o: Opcoes;
  private readonly fim = new AbortController();
  private fechamento: ReturnType<typeof setTimeout> | null = null;
  private presenca: ReturnType<typeof setInterval> | null = null;
  private jogadores: readonly string[] = [];
  private lutando = false;
  private fila: Promise<unknown> = Promise.resolve();

  constructor(opcoes: Opcoes) {
    this.o = opcoes;
  }

  iniciar(): void {
    const pendente = this.o.sessoes.aberta(this.o.mesa.mesa);
    if (pendente) this.agendarFim(pendente.vistaEm + this.fecharMs - Date.now());
  }

  parar(): void {
    this.fim.abort();
    this.cancelarFim();
    this.pararPresenca();
  }

  mudar(aberta: MesaAberta | null): void {
    if (this.fim.signal.aborted) return;
    if (aberta?.mestre) {
      this.jogadores = aberta.jogadores;
      this.cancelarFim();
      this.abrir();
      this.marcar();
      this.presenca ??= setInterval(() => {
        this.marcar();
      }, MARCAR_MS);
      return;
    }
    if (this.presenca) this.marcar();
    this.pararPresenca();
    if (!aberta) this.lutando = false;
    if (!this.fechamento && this.atual) this.agendarFim(this.fecharMs);
  }

  receber(a: Acontecimento): void {
    const { sessoes, desenho } = this.o;
    if (this.atual) sessoes.registrar(this.atual.id, a.tipo, a.titulo);
    this.o.escrever(desenho.acontecimento(a));
  }

  combate(combate: CombateDaMesa | null): void {
    const comecou = combate !== null && !this.lutando;
    this.lutando = combate !== null;
    const { atual } = this;
    if (!comecou || !atual) return;
    const inimigos = combate.participantes.filter((p) => !p.heroi && !p.oculto).map((p) => p.nome);
    const titulo = inimigos.length ? `Combate contra ${inimigos.join(', ')}` : 'Combate';
    const ultimo = this.o.sessoes.acontecimentos(atual.id).findLast((a) => a.tipo === 'combate');
    if (ultimo?.titulo !== titulo) this.o.sessoes.registrar(atual.id, 'combate', titulo);
  }

  contar(sessaoId: number, texto: string, usuarioId: string): Promise<void> {
    const { mesa, sessoes, desenho, buscar } = this.o;
    const limpo = texto.trim();
    sessoes.contar(sessaoId, limpo || null, usuarioId);
    return this.depois(async () => {
      const sessao = sessoes.obter(sessaoId);
      if (!sessao) return;
      const { historiaId } = sessao;
      if (!sessao.texto) {
        if (historiaId) await this.apagar(historiaId);
        sessoes.guardarHistoria(sessaoId, null);
        return;
      }
      const corpo = desenho.historia(mesa, sessao, sessao.texto);
      if (historiaId) {
        const trocou = await this.tentar(() => trocarNoCanal(mesa, historiaId, corpo, buscar))
          .then(() => true)
          .catch((erro: unknown) => {
            if (erro instanceof AvisoPerdido) return false;
            throw erro;
          });
        if (trocou) return;
      }
      sessoes.guardarHistoria(
        sessaoId,
        await this.tentar(() => escreverNoCanal(mesa, corpo, buscar)),
      );
    });
  }

  contarAtual(texto: string): void {
    const sessao = this.atual ?? this.o.sessoes.ultima(this.o.mesa.mesa);
    if (!sessao) return;
    this.contar(sessao.id, texto, this.o.mesa.criadoPor).catch((erro: unknown) => {
      this.avisarFalha('não consegui publicar o resumo da sessão', erro);
    });
  }

  private get atual(): SessaoVtt | undefined {
    return this.o.sessoes.aberta(this.o.mesa.mesa);
  }

  private get fecharMs(): number {
    return this.o.fecharMs ?? FECHAR_MS;
  }

  private abrir(): void {
    const { atual } = this;
    if (atual && (this.presenca || Date.now() - atual.vistaEm < this.fecharMs)) return;
    if (atual) this.encerrar(atual);
    const { mesa, sessoes, desenho, buscar } = this.o;
    const nova = sessoes.abrir(mesa.mesa);
    this.depois(async () => {
      const id = await this.tentar(() => escreverNoCanal(mesa, desenho.aviso(mesa), buscar));
      sessoes.guardarAviso(nova.id, id);
    }).catch((erro: unknown) => {
      this.avisarFalha('não consegui avisar que a mesa abriu', erro);
    });
  }

  private encerrar({ id }: SessaoVtt): void {
    const { mesa, sessoes, desenho, buscar } = this.o;
    sessoes.fechar(id);
    this.depois(async () => {
      const sessao = sessoes.obter(id);
      if (!sessao) return;
      if (sessao.avisoId) {
        await this.apagar(sessao.avisoId);
        sessoes.guardarAviso(id, null);
      }
      const rolagens = sessoes.rolagens(sessao);
      const acontecimentos = sessoes.acontecimentos(id);
      const vazia = !sessao.jogadores.length && !rolagens && !acontecimentos.length;
      if (vazia) {
        if (!sessao.texto) sessoes.apagar(id);
        return;
      }
      const corpo = desenho.fim(mesa, sessao, { rolagens, acontecimentos });
      await this.tentar(() => escreverNoCanal(mesa, corpo, buscar));
    }).catch((erro: unknown) => {
      this.avisarFalha('não consegui publicar o fim da sessão', erro);
    });
  }

  private apagar(mensagemId: string): Promise<void> {
    return this.tentar(() => apagarDoCanal(this.o.mesa, mensagemId, this.o.buscar)).catch(
      () => undefined,
    );
  }

  private depois(fazer: () => Promise<void>): Promise<void> {
    const feito = this.fila.then(fazer);
    this.fila = feito.catch(() => undefined);
    return feito;
  }

  private async tentar<T>(fazer: () => Promise<T>): Promise<T> {
    for (let vez = 1; ; vez++) {
      try {
        return await fazer();
      } catch (erro) {
        if (erro instanceof AvisoPerdido || vez >= TENTATIVAS) throw erro;
        const pausa = erro instanceof DiscordOcupado ? erro.esperaMs : REPETIR_MS;
        await esperar(pausa, undefined, { signal: this.fim.signal });
      }
    }
  }

  private avisarFalha(mensagem: string, erro: unknown): void {
    if (!this.fim.signal.aborted) this.o.log.warn(mensagem, { mesa: this.o.mesa.mesa, erro });
  }

  private marcar(): void {
    if (this.atual) this.o.sessoes.marcar(this.atual.id, this.jogadores);
  }

  private pararPresenca(): void {
    if (this.presenca) clearInterval(this.presenca);
    this.presenca = null;
  }

  private agendarFim(ms: number): void {
    this.fechamento = setTimeout(
      () => {
        this.fechamento = null;
        const { atual } = this;
        if (atual) this.encerrar(atual);
      },
      Math.max(0, ms),
    );
  }

  private cancelarFim(): void {
    if (this.fechamento) clearTimeout(this.fechamento);
    this.fechamento = null;
  }
}
