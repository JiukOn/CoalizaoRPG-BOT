import { nomeDoCampo, type Campos, type Valor } from '@coalizao/compartilhado/ficha.ts';
import type { FichaDaMesa, FichaLigada, MensagemDoBot } from '@coalizao/compartilhado/mensagens.ts';
import {
  comparar,
  decidir,
  memoriaNova,
  recusar,
  type Duvida,
  type Memoria,
} from '@coalizao/compartilhado/troca.ts';
import { mensagemDeErro } from '../bot/erros.ts';
import type { Log } from '../core/log.ts';
import { lerFicha } from '../sheets/parser.ts';
import type { RepositorioFichas } from '../sheets/repositorio.ts';
import type { FichasVtt, ParDeFichas } from '../storage/fichasVtt.ts';
import type { MesaVtt } from '../storage/mesasVtt.ts';
import type { Auditoria } from '../storage/registros.ts';
import { camposDaFicha, formatoQuebrado, limparCampos, planejarEscritas } from './camposDaPlanilha.ts';

const LER_MS = 15_000;
const JUNTAR_MS = 3_000;
const MAX_LIGADAS = 50;
const MAX_NO_HISTORICO = 300;

interface Opcoes {
  mesa: MesaVtt;
  pares: FichasVtt;
  auditoria: Auditoria;
  log: Log;
  repositorio(): RepositorioFichas;
  enviar(m: MensagemDoBot): void;
  lerMs?: number;
  juntarMs?: number;
}

interface Situacao {
  problema?: string;
  duvidas: Duvida[];
}

const resumir = (valor: Valor): Valor =>
  typeof valor === 'string' ? valor.slice(0, MAX_NO_HISTORICO) : valor;

export class FichasDaMesa {
  private readonly o: Opcoes;
  private readonly doVtt = new Map<string, Campos>();
  private readonly situacoes = new Map<string, Situacao>();
  private abas: string[] = [];
  private aberta = false;
  private ultimoAviso = '';
  private relogio: NodeJS.Timeout | undefined;
  private marcadoPara = Infinity;
  private ultimaRodada = 0;
  private fila: Promise<void> = Promise.resolve();

  constructor(opcoes: Opcoes) {
    this.o = opcoes;
  }

  mudar(mesa: { mestre: boolean } | null): void {
    const aberta = mesa?.mestre ?? false;
    if (aberta === this.aberta) return;
    if (!aberta) {
      this.parar();
      return;
    }
    this.aberta = true;
    this.enfileirar(async () => {
      await this.lerAbas();
      this.avisar(true);
    });
    this.marcar(this.o.lerMs ?? LER_MS);
  }

  parar(): void {
    this.aberta = false;
    clearTimeout(this.relogio);
    this.marcadoPara = Infinity;
    this.doVtt.clear();
    this.situacoes.clear();
    this.ultimoAviso = '';
  }

  receber(m: FichaDaMesa): void {
    if (!this.aberta) return;
    this.enfileirar(async () => {
      await this.atender(m);
    });
  }

  private enfileirar(tarefa: () => Promise<void>): void {
    this.fila = this.fila.then(async () => {
      if (!this.aberta) return;
      try {
        await tarefa();
      } catch (erro) {
        this.o.log.warn('troca de fichas com o VTT falhou', { mesa: this.o.mesa.mesa, erro });
      }
    });
  }

  private marcar(emMs: number): void {
    const quando = Date.now() + emMs;
    if (quando >= this.marcadoPara) return;
    clearTimeout(this.relogio);
    this.marcadoPara = quando;
    this.relogio = setTimeout(() => {
      this.marcadoPara = Infinity;
      this.enfileirar(() => this.rodada());
    }, emMs);
  }

  private logo(): void {
    const intervalo = this.o.juntarMs ?? JUNTAR_MS;
    this.marcar(Math.max(0, this.ultimaRodada + intervalo - Date.now()));
  }

  private pares(): ParDeFichas[] {
    return this.o.pares.daMesa(this.o.mesa.mesa);
  }

  private async lerAbas(): Promise<void> {
    try {
      this.abas = await this.o.repositorio().listarPersonagens();
    } catch (erro) {
      this.o.log.debug('não consegui listar as fichas para o VTT', { erro });
    }
  }

  private async atender(m: FichaDaMesa): Promise<void> {
    const { mesa, pares } = this.o;
    const par = this.pares().find((p) => p.heroi === m.heroi);
    if (m.type === 'bot_ficha_ligar') {
      const aba = await this.o.repositorio().encontrarAba(m.aba);
      if (!aba || (!par && this.pares().length >= MAX_LIGADAS)) return;
      const { heroi, nome } = m;
      pares.ligar(mesa.mesa, { heroi, nome, aba, memoria: memoriaNova() });
      this.situacoes.delete(heroi);
      this.registrar('vtt.ficha.ligar', aba, { heroi: nome });
      this.avisar();
      this.logo();
      return;
    }
    if (!par) return;
    if (m.type === 'bot_ficha_desligar') {
      pares.desligar(mesa.mesa, par.heroi);
      this.doVtt.delete(par.heroi);
      this.situacoes.delete(par.heroi);
      this.registrar('vtt.ficha.desligar', par.aba, {});
      this.avisar();
      return;
    }
    if (m.type === 'bot_ficha_decidir') {
      const vtt = this.doVtt.get(par.heroi);
      const ficha = (await this.o.repositorio().lerFichas([par.aba])).get(par.aba);
      if (!vtt || !ficha || ficha instanceof Error || formatoQuebrado(ficha)) return;
      this.lembrar(par, decidir(par.memoria, camposDaFicha(ficha), vtt, m.escolhas));
      this.logo();
      return;
    }
    if (m.nome !== par.nome) {
      this.doVtt.delete(par.heroi);
      this.situacoes.set(par.heroi, {
        duvidas: [],
        problema: `Este herói se chamava "${par.nome}" quando foi ligado. Confira se é o mesmo e ligue de novo.`,
      });
      this.avisar();
      return;
    }
    if (m.recusas?.length) {
      let { memoria } = par;
      for (const { campo, valor } of m.recusas) {
        const motivo = 'O VTT não tem esse nome no catálogo.';
        memoria = recusar(memoria, campo, { lado: 'vtt', valor, motivo });
      }
      this.lembrar(par, memoria);
    }
    this.doVtt.set(par.heroi, limparCampos(m.campos));
    this.logo();
  }

  private async rodada(): Promise<void> {
    this.ultimaRodada = Date.now();
    this.marcar(this.o.lerMs ?? LER_MS);
    const pares = this.pares().filter((p) => this.doVtt.has(p.heroi));
    if (pares.length) {
      try {
        const fichas = await this.o.repositorio().lerFichas(pares.map((p) => p.aba));
        for (const par of pares) {
          const ficha = fichas.get(par.aba);
          if (!ficha || ficha instanceof Error) this.falhou(par, ficha);
          else await this.trocar(par, camposDaFicha(ficha), formatoQuebrado(ficha));
        }
      } catch (erro) {
        for (const par of pares) this.falhou(par, erro);
      }
    }
    await this.lerAbas();
    this.avisar();
  }

  private falhou(par: ParDeFichas, erro: unknown): void {
    const { texto, inesperado } = mensagemDeErro(erro);
    if (inesperado) this.o.log.error('falha ao trocar uma ficha', { aba: par.aba, erro });
    const duvidas = this.situacoes.get(par.heroi)?.duvidas ?? [];
    this.situacoes.set(par.heroi, { duvidas, problema: texto });
  }

  private async trocar(par: ParDeFichas, lida: Campos, quebrada: string | null): Promise<void> {
    const vtt = this.doVtt.get(par.heroi);
    if (!vtt || !this.aberta) return;
    if (quebrada) {
      this.situacoes.set(par.heroi, { duvidas: [], problema: quebrada });
      return;
    }
    let troca = comparar(par.memoria, lida, vtt);
    if (troca.paraPlanilha.length) {
      try {
        troca = await this.gravar(par, vtt);
      } catch (erro) {
        this.falhou(par, erro);
        return;
      }
    }
    this.lembrar(par, troca.memoria);
    this.situacoes.set(par.heroi, { duvidas: troca.duvidas });
    if (troca.paraVtt.length) {
      this.o.enviar({ type: 'bot_ficha_mudar', heroi: par.heroi, mudancas: troca.paraVtt });
    }
  }

  private async gravar(par: ParDeFichas, vtt: Campos) {
    const { troca, plano } = await this.o.repositorio().alterar(par.aba, (grade) => {
      const ficha = lerFicha(par.aba, grade);
      const quebrada = formatoQuebrado(ficha);
      if (quebrada) throw new Error(quebrada);
      const troca = comparar(par.memoria, camposDaFicha(ficha), vtt);
      const plano = planejarEscritas(grade, troca.paraPlanilha);
      return { escritas: plano.escritas, resultado: { troca, plano } };
    });
    let memoria = troca.memoria;
    for (const { campo, valor, motivo } of plano.recusadas) {
      memoria = recusar(memoria, campo, { lado: 'planilha', valor, motivo });
    }
    const combinado = { ...memoria.combinado };
    const feitos = new Set(plano.feitas.map((m) => m.campo));
    for (const { campo, para } of plano.feitas) {
      if (para === null) Reflect.deleteProperty(combinado, campo);
      else combinado[campo] = para;
    }
    if (plano.feitas.length) {
      this.registrar('vtt.ficha', par.aba, {
        mudancas: plano.feitas.map(({ campo, de, para }) => ({
          nome: nomeDoCampo(campo, para ?? de),
          de: resumir(de) ?? 'nada',
          para: resumir(para) ?? 'nada',
        })),
      });
    }
    const aceitos = memoria.aceitos.filter((c) => !feitos.has(c));
    return { ...troca, memoria: { ...memoria, combinado, aceitos } };
  }

  private lembrar(par: ParDeFichas, memoria: Memoria): void {
    if (JSON.stringify(memoria) === JSON.stringify(par.memoria)) return;
    par.memoria = memoria;
    this.o.pares.lembrar(this.o.mesa.mesa, par.heroi, memoria);
  }

  private registrar(acao: string, aba: string, detalhes: Record<string, unknown>): void {
    const { mesa, auditoria } = this.o;
    auditoria.registrar({
      guildId: mesa.guildId,
      usuarioId: mesa.criadoPor,
      acao,
      alvo: aba,
      detalhes: { ...detalhes, mesa: mesa.nome },
    });
  }

  private avisar(recomecar = false): void {
    if (!this.aberta) return;
    const ligadas = this.pares().map(({ heroi, nome, aba, memoria }): FichaLigada => {
      const { problema, duvidas = [] } = this.situacoes.get(heroi) ?? {};
      const recusas = Object.entries(memoria.recusados).map(([campo, r]) => ({ campo, ...r }));
      return { heroi, nome, aba, duvidas, recusas, ...(problema && { problema }) };
    });
    const texto = JSON.stringify([this.abas, ligadas]);
    if (texto === this.ultimoAviso && !recomecar) return;
    this.ultimoAviso = texto;
    this.o.enviar({ type: 'bot_fichas', recomecar, abas: this.abas, ligadas });
  }
}

