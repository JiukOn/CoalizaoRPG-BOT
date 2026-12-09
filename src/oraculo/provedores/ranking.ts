import type { ModeloListado, NomeProvedor } from './tipos.ts';

/**
 * Ordena os modelos que uma chave enxerga para o Oráculo: primeiro os leves e rápidos
 * (flash, lite, nano, mini, haiku), do mais novo para o mais antigo; depois os médios; por
 * último os pesados (pro, opus). Modelos que não servem para conversa em texto (imagem, áudio,
 * embeddings, agentes) ficam de fora.
 */

/** Quanto menor, mais leve. */
export type Porte = 0 | 1 | 2;
export const PORTE = { leve: 0, medio: 1, pesado: 2 } as const;

export interface InfoModelo extends ModeloListado {
  porte: Porte;
  /** Dentro do mesmo porte e versão: 0 = flash/mini/haiku, 1 = lite/nano (mais fracos). */
  subPorte: number;
  /** Números da versão, ex.: gemini-3.8-flash → [3, 8]. Vazio quando não tem (aliases). */
  versao: number[];
  /** Pré-lançamento, experimental ou datado (ex.: -preview-05-20). */
  preliminar: boolean;
  /** Alias que aponta sempre para o mais novo (ex.: gemini-flash-latest). */
  alias: boolean;
}

/** Não são modelos de conversa em texto, ou não aceitam o formato do Oráculo. */
const FORA =
  /(?:^|[-_.])(?:tts|image|imagen|img|embed(?:ding)?|aqa|transcribe|audio|realtime|live|whisper|dall-e|sora|veo|lyria|robotics|computer-use|deep-research|antigravity|banana|omni|gemma|customtools|search|moderation|codex|guard|vision-only)(?:$|[-_.])|^(?:text-|tts-|babbage|davinci)/i;

const LEVE_FORTE = /(?:^|[-_.])(?:flash|mini|haiku|small|fast)(?:$|[-_.])/i;
const LEVE_FRACO = /(?:^|[-_.])(?:lite|nano|tiny|micro|8b)(?:$|[-_.])/i;
const PESADO = /(?:^|[-_.])(?:pro|opus|ultra|large|o1|o3)(?:$|[-_.])/i;
const PRELIMINAR = /(?:^|[-_.])(?:preview|exp|experimental|beta|alpha)(?:$|[-_.])|-\d{2}-\d{2}$/i;

/** Versão principal do nome: "gemini-3.8-flash" → [3,8]; "claude-haiku-5-5" → [5,5]; "gpt-4o-mini" → [4]. */
export function versaoDe(nome: string): number[] {
  const n = nome.toLowerCase().replace(/-\d{8}$/, ''); // tira datas tipo -20241022
  // claude-haiku-5-5 / claude-3-5-haiku: números separados por hífen logo após a família
  const claude = /^claude-(?:[a-z]+-)?(\d+)(?:-(\d))?(?:-|$)/.exec(n);
  if (claude?.[1]) return claude[2] ? [Number(claude[1]), Number(claude[2])] : [Number(claude[1])];
  const m = /(?:^|[-_])v?(\d+(?:\.\d+)*)/.exec(n);
  if (!m?.[1]) return [];
  return m[1].split('.').map(Number);
}

export function analisarModelo(m: ModeloListado): InfoModelo | null {
  // No Azure o nome do deployment é livre; a família vem do modelo por trás dele.
  const nome = (m.modelo || m.id).toLowerCase();
  if (FORA.test(nome)) return null;
  const leveFraco = LEVE_FRACO.test(nome);
  const leve = leveFraco || LEVE_FORTE.test(nome);
  const porte: Porte = leve ? PORTE.leve : PESADO.test(nome) ? PORTE.pesado : PORTE.medio;
  return {
    ...m,
    porte,
    subPorte: leveFraco ? 1 : 0,
    versao: versaoDe(nome),
    preliminar: PRELIMINAR.test(nome),
    alias: /latest$/.test(nome),
  };
}

function compararVersao(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (b[i] ?? 0) - (a[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Ordem de preferência: porte, versão mais nova, estável antes de prévia, flash antes de lite. */
export function compararModelos(a: InfoModelo, b: InfoModelo): number {
  if (a.porte !== b.porte) return a.porte - b.porte;
  // Aliases (…-latest) vêm depois dos modelos com versão do mesmo porte.
  if (a.alias !== b.alias) return a.alias ? 1 : -1;
  const v = compararVersao(a.versao, b.versao);
  if (v !== 0) return v;
  if (a.preliminar !== b.preliminar) return a.preliminar ? 1 : -1;
  if (a.subPorte !== b.subPorte) return a.subPorte - b.subPorte;
  return a.id.localeCompare(b.id);
}

/** Filtra e ordena. Anthropic e Google listam também modelos antigos; todos entram, no fim da fila. */
export function ordenarModelos(_provedor: NomeProvedor, lista: readonly ModeloListado[]): string[] {
  const vistos = new Set<string>();
  return lista
    .map(analisarModelo)
    .filter((m): m is InfoModelo => m !== null)
    .sort(compararModelos)
    .map((m) => m.id)
    .filter((id) => (vistos.has(id) ? false : (vistos.add(id), true)));
}
