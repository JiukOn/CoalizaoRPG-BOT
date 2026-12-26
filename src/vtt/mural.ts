import {
  AvisoPerdido,
  DiscordOcupado,
  publicarNoCanal,
  type Buscar,
  type Pareamento,
} from '@coalizao/compartilhado/ligacao.ts';
import type { Log } from '../core/log.ts';
import { cortar } from '../bot/visual.ts';

const JUNTAR_MS = 1_500;
const MAX_MENSAGEM = 1_900;
const MAX_FILA = 200;
const MAX_FALHAS = 5;

export class Mural {
  private readonly mesa: Pareamento;
  private readonly log: Log;
  private readonly buscar: Buscar | undefined;
  private readonly juntarMs: number;
  private fila: string[] = [];
  private falhas = 0;
  private relogio: ReturnType<typeof setTimeout> | null = null;

  constructor(o: { mesa: Pareamento; log: Log; buscar?: Buscar; juntarMs?: number }) {
    this.mesa = o.mesa;
    this.log = o.log;
    this.buscar = o.buscar;
    this.juntarMs = o.juntarMs ?? JUNTAR_MS;
  }

  escrever(texto: string): void {
    this.fila = [...this.fila, cortar(texto, MAX_MENSAGEM)].slice(-MAX_FILA);
    this.agendar(this.juntarMs);
  }

  parar(): void {
    if (this.relogio) clearTimeout(this.relogio);
    this.fila = [];
  }

  private agendar(ms: number): void {
    this.relogio ??= setTimeout(() => {
      void this.publicar();
    }, ms);
  }

  private async publicar(): Promise<void> {
    const levar: string[] = [];
    let tamanho = 0;
    for (const texto of this.fila) {
      if (levar.length && tamanho + texto.length + 1 > MAX_MENSAGEM) break;
      levar.push(texto);
      tamanho += texto.length + 1;
    }
    let pausa = this.juntarMs;
    try {
      if (levar.length) await publicarNoCanal(this.mesa, levar.join('\n'), this.buscar);
      this.fila.splice(0, levar.length);
      this.falhas = 0;
    } catch (erro) {
      this.falhas++;
      if (erro instanceof DiscordOcupado) pausa = erro.esperaMs;
      else pausa = 5_000;
      if (erro instanceof AvisoPerdido || this.falhas >= MAX_FALHAS) {
        this.log.warn('desisti de publicar rolagens do VTT', { mesa: this.mesa.mesa, erro });
        this.fila = [];
        this.falhas = 0;
      }
    }
    this.relogio = null;
    if (this.fila.length) this.agendar(pausa);
  }
}
