import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { rename, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { SenhaDaCopia } from '@coalizao/compartilhado/mensagens.ts';
import type { Log } from '../core/log.ts';
import { chaveBusca } from '../core/text.ts';
import type { MesaVtt } from '../storage/mesasVtt.ts';
import type { MesaAberta } from './ligacao.ts';

const MEGA = 1024 * 1024;
const MAX_COPIA = 300 * MEGA;
const DISCO_LIVRE = 1024 * MEGA;
const DIAS_POR_CAMPANHA = 5;
const MAX_COPIAS = 10;
const COMECAR_MS = 60_000;
const REPETIR_MS = 60 * 60_000;
const SAIDA_MS = 5_000;
const TRANSFERIR_MS = 12 * 60_000;
const NOME = /^(\d{13})_([a-z0-9-]{1,40})_([\da-f]{8})_(\d+)\.coalizao\.gz$/;
const VERSAO = /^([\da-f]{8})[\da-f-]*:(\d+)$/;

export interface Copia {
  em: number;
  mesa: string;
  campanha: string;
  revisao: number;
  arquivo: string;
  tamanho: number;
}

export const apelidoDaMesa = (nome: string) =>
  chaveBusca(nome)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'mesa';

const dia = (em: number) => new Date(em).toISOString().slice(0, 10);

export class CopiasDaCampanha {
  private readonly raiz: string;

  constructor(raiz: string) {
    this.raiz = raiz;
  }

  pasta(guildId: string): string {
    const pasta = join(this.raiz, guildId);
    mkdirSync(pasta, { recursive: true, mode: 0o700 });
    return pasta;
  }

  listar(guildId: string): Copia[] {
    const pasta = this.pasta(guildId);
    return readdirSync(pasta)
      .flatMap((nome) => {
        const [, em, mesa = '', campanha = '', revisao] = NOME.exec(nome) ?? [];
        const arquivo = join(pasta, nome);
        return em
          ? [
              {
                em: Number(em),
                mesa,
                campanha,
                revisao: Number(revisao),
                arquivo,
                tamanho: statSync(arquivo).size,
              },
            ]
          : [];
      })
      .sort((a, b) => b.em - a.em);
  }

  async guardar(
    mesa: MesaVtt,
    { campanha, revisao }: Pick<Copia, 'campanha' | 'revisao'>,
    origem: Readable,
    em: number,
    signal: AbortSignal,
  ): Promise<void> {
    const pasta = this.pasta(mesa.guildId);
    const parcial = join(pasta, `.${randomUUID()}.parcial`);
    try {
      await pipeline(origem, limitar(MAX_COPIA), createWriteStream(parcial, { mode: 0o600 }), {
        signal,
      });
      const nome = `${em}_${apelidoDaMesa(mesa.nome)}_${campanha}_${revisao}.coalizao.gz`;
      await rename(parcial, join(pasta, nome));
    } finally {
      rmSync(parcial, { force: true });
    }
    this.limpar(mesa.guildId);
  }

  async temEspaco(guildId: string): Promise<boolean> {
    const { bavail, bsize } = await statfs(this.pasta(guildId));
    return bavail * bsize > DISCO_LIVRE;
  }

  private limpar(guildId: string): void {
    const dias = new Map<string, Set<string>>();
    let guardadas = 0;
    for (const { arquivo, campanha, em } of this.listar(guildId)) {
      const vistos = dias.get(campanha) ?? new Set();
      dias.set(campanha, vistos);
      const cabe =
        !vistos.has(dia(em)) && vistos.size < DIAS_POR_CAMPANHA && guardadas < MAX_COPIAS;
      if (cabe) {
        vistos.add(dia(em));
        guardadas++;
      } else rmSync(arquivo);
    }
  }
}

function limitar(maximo: number): Transform {
  let total = 0;
  return new Transform({
    transform(pedaco: Buffer, _codificacao, pronto) {
      total += pedaco.length;
      if (total > maximo) pronto(new Error('A cópia da campanha passou do limite.'));
      else pronto(null, pedaco);
    },
  });
}

export interface OpcoesDaCopia {
  mesa: MesaVtt;
  copias: CopiasDaCampanha;
  log: Log;
  pedirSenha: () => Promise<SenhaDaCopia | null>;
  contar: (em: number) => void;
  comecarMs?: number;
}

export class CopiaDaMesa {
  private readonly o: OpcoesDaCopia;
  private readonly fim = new AbortController();
  private relogio: ReturnType<typeof setTimeout> | null = null;
  private aberta: MesaAberta | null = null;
  private copiando = false;
  private proxima = REPETIR_MS;

  constructor(opcoes: OpcoesDaCopia) {
    this.o = opcoes;
  }

  mudar(aberta: MesaAberta | null): void {
    const antes = this.aberta;
    this.aberta = aberta;
    if (!aberta) this.cancelar();
    else if (!antes) this.agendar(this.o.comecarMs ?? COMECAR_MS);
    else if (antes.mestre && !aberta.mestre) this.agendar(this.o.comecarMs ?? SAIDA_MS);
  }

  parar(): void {
    this.fim.abort();
    this.cancelar();
  }

  async enviar({ arquivo, tamanho }: Copia): Promise<string> {
    const senha = await this.o.pedirSenha();
    if (!senha) throw new Error('A mesa não respondeu ao pedido da cópia.');
    const corpo: unknown = Readable.toWeb(createReadStream(arquivo));
    const resposta = await this.chamar(senha.senha, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/gzip', 'Content-Length': String(tamanho) },
      body: corpo as NonNullable<RequestInit['body']>,
      duplex: 'half',
    });
    const { file } = (await resposta.json()) as { file: string };
    return file;
  }

  private async copiar(): Promise<void> {
    const { mesa, copias, contar } = this.o;
    const senha = await this.o.pedirSenha();
    const [, campanha, revisao] = VERSAO.exec(senha?.versao ?? '') ?? [];
    if (!senha || !campanha) return;
    const atual = { campanha, revisao: Number(revisao) };
    const ultima = copias.listar(mesa.guildId).find((c) => c.campanha === campanha);
    if (ultima?.revisao === atual.revisao) {
      contar(ultima.em);
      return;
    }
    if (ultima) contar(ultima.em);
    if (!(await copias.temEspaco(mesa.guildId))) throw new Error('O disco está quase cheio.');
    const resposta = await this.chamar(senha.senha, { method: 'GET' });
    if (!resposta.body) throw new Error('A cópia da campanha veio vazia.');
    const em = Date.now();
    await copias.guardar(
      mesa,
      atual,
      Readable.from(resposta.body),
      em,
      this.fim.signal,
    );
    contar(em);
    this.o.log.info('campanha do VTT copiada', { mesa: mesa.mesa });
  }

  private async chamar(
    senha: string,
    opcoes: Omit<RequestInit, 'headers'> & { headers?: Record<string, string>; duplex?: 'half' },
  ): Promise<Response> {
    if (!this.aberta) throw new Error('A mesa fechou.');
    const resposta = await fetch(`${this.aberta.endereco}/api/campaign-copy`, {
      ...opcoes,
      headers: { ...opcoes.headers, Authorization: `Bearer ${senha}` },
      redirect: 'error',
      signal: AbortSignal.any([this.fim.signal, AbortSignal.timeout(TRANSFERIR_MS)]),
    });
    if (!resposta.ok) throw new Error(`A mesa respondeu ${resposta.status} ao pedido da cópia.`);
    return resposta;
  }

  private agendar(ms: number): void {
    this.cancelar();
    this.relogio = setTimeout(() => {
      this.relogio = null;
      void this.tentar();
    }, ms);
  }

  private async tentar(): Promise<void> {
    if (this.copiando) {
      this.proxima = this.o.comecarMs ?? SAIDA_MS;
      return;
    }
    this.copiando = true;
    this.proxima = REPETIR_MS;
    try {
      await this.copiar();
    } catch (erro) {
      if (!this.fim.signal.aborted) {
        this.o.log.warn('não consegui copiar a campanha do VTT', {
          mesa: this.o.mesa.mesa,
          erro,
        });
      }
    }
    this.copiando = false;
    if (!this.aberta || this.relogio || this.fim.signal.aborted) return;
    this.agendar(this.proxima);
  }

  private cancelar(): void {
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = null;
  }
}
