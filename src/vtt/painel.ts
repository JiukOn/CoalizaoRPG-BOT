import {
  apagarDoCanal,
  AvisoPerdido,
  DiscordOcupado,
  escreverNoCanal,
  trocarNoCanal,
  type Buscar,
  type Pareamento,
} from '@coalizao/compartilhado/ligacao.ts';
import type { CombateDaMesa } from '@coalizao/compartilhado/mensagens.ts';
import type { Log } from '../core/log.ts';

const JUNTAR_MS = 700;
const TENTAR_DE_NOVO_MS = 5_000;
const MAX_FALHAS = 5;

export type Desenhar = (combate: CombateDaMesa | null, o: { chamar: boolean }) => object;

const vezDe = ({ rodada, vez, participantes }: CombateDaMesa) =>
  [rodada, vez, participantes[vez]?.nome].join('|');

export interface Painel {
  id: string;
  vez: string;
}

export class PainelDeCombate {
  private readonly mesa: Pareamento;
  private readonly log: Log;
  private readonly desenhar: Desenhar;
  private readonly buscar: Buscar | undefined;
  private readonly juntarMs: number;
  private combate: CombateDaMesa | null = null;
  private readonly lembrar: ((painel: Painel | null) => void) | undefined;
  private mensagem: Painel | null;
  private relogio: ReturnType<typeof setTimeout> | null = null;
  private publicando = false;
  private mudou = false;
  private parado = false;
  private falhas = 0;

  constructor(o: {
    mesa: Pareamento;
    log: Log;
    desenhar: Desenhar;
    buscar?: Buscar;
    juntarMs?: number;
    anterior?: Painel | null;
    lembrar?: (painel: Painel | null) => void;
  }) {
    this.mesa = o.mesa;
    this.log = o.log;
    this.desenhar = o.desenhar;
    this.mensagem = o.anterior ?? null;
    this.lembrar = o.lembrar;
    this.buscar = o.buscar;
    this.juntarMs = o.juntarMs ?? JUNTAR_MS;
  }

  mudar(combate: CombateDaMesa | null): void {
    this.combate = combate;
    this.mudou = true;
    this.agendar(this.juntarMs);
  }

  parar(): void {
    this.parado = true;
    if (this.relogio) clearTimeout(this.relogio);
  }

  private agendar(ms: number): void {
    if (this.publicando || this.parado) return;
    this.relogio ??= setTimeout(() => {
      this.relogio = null;
      void this.publicar();
    }, ms);
  }

  private async publicar(): Promise<void> {
    this.publicando = true;
    this.mudou = false;
    let pausa = this.juntarMs;
    try {
      await this.mostrar(this.combate);
      this.falhas = 0;
    } catch (erro) {
      this.falhas++;
      this.mudou = this.falhas < MAX_FALHAS;
      pausa = erro instanceof DiscordOcupado ? erro.esperaMs : TENTAR_DE_NOVO_MS;
      if (!this.mudou) {
        this.falhas = 0;
        this.log.warn('não consegui mostrar o combate do VTT', { mesa: this.mesa.mesa, erro });
      }
    }
    this.publicando = false;
    if (this.mudou) this.agendar(pausa);
  }

  private async mostrar(combate: CombateDaMesa | null): Promise<void> {
    const antiga = this.mensagem;
    if (!combate) {
      if (antiga) await this.trocar(antiga.id, this.desenhar(null, { chamar: false }));
      this.guardar(null);
      return;
    }
    const vez = vezDe(combate);
    if (antiga?.vez === vez) {
      if (await this.trocar(antiga.id, this.desenhar(combate, { chamar: false }))) return;
    }
    const corpo = this.desenhar(combate, { chamar: antiga?.vez !== vez });
    this.guardar({ id: await escreverNoCanal(this.mesa, corpo, this.buscar), vez });
    if (antiga) await apagarDoCanal(this.mesa, antiga.id, this.buscar).catch(() => undefined);
  }

  private guardar(painel: Painel | null): void {
    if (this.mensagem === painel) return;
    this.mensagem = painel;
    this.lembrar?.(painel);
  }

  private async trocar(id: string, corpo: object): Promise<boolean> {
    try {
      await trocarNoCanal(this.mesa, id, corpo, this.buscar);
      return true;
    } catch (erro) {
      if (erro instanceof AvisoPerdido) return false;
      throw erro;
    }
  }
}
