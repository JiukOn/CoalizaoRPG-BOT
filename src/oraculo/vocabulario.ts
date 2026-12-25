import { chaveBusca } from '../core/text.ts';

const GIRIAS: readonly [RegExp, string][] = [
  [/\b(?:hp|vida|pv|cura|recupero|recuperar)\b/, 'recuperar descanso vitalidade'],
  [/\b(?:mana|mp|estamina|folego)\b/, 'energia recuperar descanso'],
  [/\b(?:dorm\w+|durm\w+|sono|cochil\w+|acampar)\b/, 'descanso'],
  [/\b(?:dinheiro|grana|moedas?|gold|ouro)\b/, 'ouris moeda'],
  [/\b(?:fug\w+|foge|desvi\w+|escap\w+|esquiv\w+)\b/, 'esquiva destreza'],
  [/\b(?:quebr\w+|estrag\w+|desgast\w+|consert\w+|repar(?:ar|o|os))\b/, 'durabilidade desgaste'],
  [/\b(?:and(?:ar|o|a)|corr(?:er|o|e)|metros|desloc\w+|passos)\b/, 'movimentacao curta'],
  [/\b(?:viaj\w+|viage(?:m|ns)|km|quilometros)\b/, 'movimentacao longa'],
  [/\b(?:peso|pesado|carreg\w+|mochila|aguent\w+)\b/, 'capacidade carga peso'],
  [/\b(?:up|upar|upei|upo|level|lvl|subir|subo)\b/, 'nivel experiencia xp progressao'],
  [/\b(?:brig\w+|treta|porrada|batalhar)\b/, 'combate'],
  [/\b(?:quem (?:joga|comeca|age|ataca|vai)|age primeiro|ordem dos turnos)\b/, 'iniciativa turno'],
  [/\b(?:minha vez|vez de jogar|cada rodada|por rodada)\b/, 'turno combate acao principal'],
  [/\b(?:socos?|chutes?|mao limpa|maos nuas|punhos?)\b/, 'dano desarmado ataque'],
  [/\b(?:machuc\w+|ferir|firo)\b/, 'dano'],
  [/\b(?:escond\w+|sorrateir\w+|despercebid\w+|sem (?:ser visto|ninguem ver))\b/, 'furtividade'],
  [/\b(?:disfarc\w+|blef\w+|engan\w+|ment\w+|mint\w+)\b/, 'mentir mentira disfarce carisma'],
  [/\b(?:fechaduras?|cadeados?|arromb\w+|trancad\w+)\b/, 'tranca invasao furtividade'],
  [/\b(?:procur\w+|vasculh\w+|pistas?|desvend\w+|descobrir)\b/, 'investigacao'],
  [/\b(?:bichos?|animal|animais|monstros?|criaturas?)\b/, 'criatura bestiario'],
  [/\b(?:montar em|cavalg\w+|da (?:pra|para) montar)\b/, 'montaria'],
  [/\b(?:doente|doencas?|gripe)\b/, 'doenca cura'],
  [/\b(?:racas?)\b/, 'especie'],
  [
    /\b(?:tir(?:ei|ar|o|ou)|rol(?:ei|ou)|cai(?:u|r)) (?:um |o )?\d+\b/,
    'resultado classificacao dado',
  ],
  [/\b(?:critico|erro critico|falha critica)\b/, 'desastre critico classificacao'],
  [/\b(?:medo|panico|confus\w+|ansiedade)\b/, 'psicologico inativacao'],
  [/\b(?:feiticos?|magias?)\b/, 'habilidade energia'],
];

export function traduzirGirias(texto: string): string {
  const chave = chaveBusca(texto).replace(/[^a-z0-9]+/g, ' ');
  return GIRIAS.filter(([p]) => p.test(chave))
    .map(([, t]) => t)
    .join(' ');
}

const COMUNS = new Set(
  (
    'acho agora ainda algum alguem alguma antes aquele aquela assim cada coisa como conta contra ' +
    'devia disse dizer entao estar estava esses essas estou existe fala falar fazer ficar fosse ' +
    'gente gosto isto legal lugar maior melhor menor mesmo minha minhas muita muitas muito nessa ' +
    'nesse ninguem nossa nosso nunca nada outra outro parte passa pessoa podem poder porque posso ' +
    'pouco preciso primeiro quais qualquer quando quanto quanta quantos quantas quase quero ' +
    'quem saber seria sempre sobre somos tanto tenho todas todos tudo valeu vamos voces vezes ' +
    'comparar compara casar pescar barco bruxa canhao corda tocha racao botao rodada rodadas ' +
    'esquecer esqueci resposta pergunta perguntas ensina domingo pessoal entretanto comando ' +
    'recomenda recomende sugere ajuda ajudar ' +
    'serve servem bicho bichos feito feita fiquei conto conte grupo jogar jogo jogos sabia sabe sinto certo'
  ).split(' '),
);

export function distancia(a: string, b: string, teto: number): number {
  if (Math.abs(a.length - b.length) > teto) return teto + 1;
  let anterior: number[] = [];
  let atual = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nova = [i];
    for (let j = 1; j <= b.length; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let valor = Math.min(
        (atual[j] ?? 0) + 1,
        (nova[j - 1] ?? 0) + 1,
        (atual[j - 1] ?? 0) + custo,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        valor = Math.min(valor, (anterior[j - 2] ?? 0) + 1);
      nova.push(valor);
    }
    anterior = atual;
    atual = nova;
    if (Math.min(...nova) > teto) return teto + 1;
  }
  return atual[b.length] ?? teto + 1;
}

const PESO_FORTE = 5;
const CURTA = 7;

export class Vocabulario {
  private readonly palavras = new Map<string, number>();
  private readonly inicios = new Set<string>();
  private readonly fortes = new Set<string>();

  acrescentar(texto: string, peso = 1): this {
    for (const p of chaveBusca(texto).split(/[^a-z]+/)) {
      if (p.length < 3) continue;
      if (peso >= PESO_FORTE) this.fortes.add(p);
      this.palavras.set(p, (this.palavras.get(p) ?? 0) + peso);
      if (p.length >= 5) this.inicios.add(p.slice(0, Math.max(4, p.length - 2)));
    }
    return this;
  }

  juntar(outro: Vocabulario): this {
    for (const [p, peso] of outro.palavras)
      this.palavras.set(p, (this.palavras.get(p) ?? 0) + peso);
    for (const i of outro.inicios) this.inicios.add(i);
    for (const f of outro.fortes) this.fortes.add(f);
    return this;
  }

  tem(palavra: string): boolean {
    return this.palavras.has(chaveBusca(palavra));
  }

  corrigir(texto: string): string {
    return texto.replace(/\p{L}{5,}/gu, (original) => {
      const palavra = chaveBusca(original);
      if (this.conhecida(palavra)) return original;
      const teto = palavra.length >= 10 ? 2 : 1;
      let melhor = original;
      let nota = -Infinity;
      for (const [candidata, peso] of this.palavras) {
        if (candidata.length < 4 || candidata[0] !== palavra[0]) continue;
        if (palavra.length <= CURTA && !this.fortes.has(candidata)) continue;
        const d = distancia(palavra, candidata, teto);
        if (d > teto) continue;
        const pontos = Math.log(1 + peso) - d * 10;
        if (pontos > nota) {
          nota = pontos;
          melhor = candidata;
        }
      }
      return melhor;
    });
  }

  private conhecida(palavra: string): boolean {
    if (this.palavras.has(palavra) || COMUNS.has(palavra)) return true;
    if (traduzirGirias(palavra)) return true;
    if (/(?:ei|ou|ava|avam|aram|ando|endo|indo|aria|eria|iria|asse|esse|isse|mente)$/.test(palavra))
      return true;
    const semPlural = palavra.replace(/(?:es|s)$/, '');
    return (
      this.palavras.has(semPlural) ||
      (/(?:ar|er|ir|am|em|as|os|a|o|e)$/.test(palavra) &&
        this.inicios.has(palavra.slice(0, Math.max(4, palavra.length - 2))) &&
        ['a', 'e', 'o'].some((v) =>
          this.palavras.has(palavra.replace(/(?:ar|er|ir|am|em|as|os|a|o|e)$/, v)),
        ))
    );
  }
}
