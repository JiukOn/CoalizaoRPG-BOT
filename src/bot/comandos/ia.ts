import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { ehProvedor } from '../../oraculo/index.ts';
import {
  NOME_PROVEDOR,
  ProvedorAutomatico,
  PROVEDORES,
  type Credenciais,
  type NomeProvedor,
} from '../../oraculo/provedores/index.ts';
import { nomeModelo } from '../../oraculo/provedores/tipos.ts';
import { adiar, responder, type Comando, type Interacao } from '../comando.ts';
import { ErroUsuario } from '../erros.ts';
import type { Servicos } from '../servicos.ts';
import { COR, embed, seguro } from '../visual.ts';

/**
 * `/ia`: cada pessoa traz as próprias chaves de IA (BYOK), uma de cada provedor que quiser.
 * A chave é só de quem cadastrou: o Oráculo usa a chave de quem pergunta, em qualquer servidor,
 * e ninguém mais vê, usa ou apaga. Com uma chave o Oráculo já funciona; com mais, os outros
 * provedores viram reserva. Todas as respostas são privadas.
 */

const ESCOLHAS_PROVEDOR = PROVEDORES.map((p) => ({ name: NOME_PROVEDOR[p], value: p }));
const AUTOMATICO = 'automatico';
const TODAS = 'todas';

const dados = new SlashCommandBuilder()
  .setName('ia')
  .setDescription('Suas chaves de IA para o Oráculo (Gemini, Claude ou Azure); só você usa')
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((sc) =>
    sc
      .setName('chave')
      .setDescription(
        'Adiciona ou troca a sua chave de um provedor; ela é testada e guardada cifrada',
      )
      .addStringOption((o) =>
        o
          .setName('provedor')
          .setDescription('De qual empresa é a chave')
          .setRequired(true)
          .addChoices(...ESCOLHAS_PROVEDOR),
      )
      .addStringOption((o) =>
        o
          .setName('chave')
          .setDescription('A chave da API, copiada do painel do provedor')
          .setRequired(true)
          .setMaxLength(400),
      )
      .addStringOption((o) =>
        o
          .setName('endpoint')
          .setDescription('Só para Azure: endereço do recurso, como https://nome.openai.azure.com')
          .setMaxLength(200),
      )
      .addStringOption((o) =>
        o
          .setName('modelo')
          .setDescription(
            'Modelo preferido (no Azure, o nome do deployment); se vazio, o bot escolhe',
          )
          .setMaxLength(100),
      )
      .addBooleanOption((o) =>
        o.setName('preferido').setDescription('Tenta este provedor antes dos outros'),
      ),
  )
  .addSubcommand((sc) =>
    sc
      .setName('modelo')
      .setDescription('Escolhe o modelo preferido de um provedor; se vazio, volta ao automático')
      .addStringOption((o) =>
        o
          .setName('provedor')
          .setDescription('Provedor do modelo')
          .setRequired(true)
          .addChoices(...ESCOLHAS_PROVEDOR),
      )
      .addStringOption((o) =>
        o
          .setName('modelo')
          .setDescription('Um dos modelos da sua chave; se vazio, o bot escolhe')
          .setMaxLength(100)
          .setAutocomplete(true),
      ),
  )
  .addSubcommand((sc) =>
    sc
      .setName('preferido')
      .setDescription('Define qual dos seus provedores o Oráculo tenta primeiro')
      .addStringOption((o) =>
        o
          .setName('provedor')
          .setDescription('Provedor, ou Automático para o bot decidir')
          .setRequired(true)
          .addChoices({ name: 'Automático', value: AUTOMATICO }, ...ESCOLHAS_PROVEDOR),
      ),
  )
  .addSubcommand((sc) =>
    sc
      .setName('remover')
      .setDescription('Apaga a sua chave de um provedor, ou todas')
      .addStringOption((o) =>
        o
          .setName('provedor')
          .setDescription('Chave a apagar')
          .setRequired(true)
          .addChoices(...ESCOLHAS_PROVEDOR, { name: 'Todas', value: TODAS }),
      ),
  )
  .addSubcommand((sc) =>
    sc
      .setName('ver')
      .setDescription('Mostra as suas chaves, os modelos e a ordem em que são tentados'),
  );

/** Resumo das chaves da pessoa e da ordem de tentativa. */
export function descreverIa(usuarioId: string, s: Servicos): string {
  if (!s.oraculo.disponivel) return 'Desligada: o bot está sem a chave mestra do Oráculo.';
  const chaves = s.oraculo.chaves(usuarioId);
  if (chaves.length === 0) return 'Você não tem nenhuma chave cadastrada. Use `/ia chave`.';
  const preferido = s.oraculo.preferido(usuarioId);
  const ordem = s.oraculo.ordem(usuarioId);
  const linhas = ordem.flatMap((p, n) => {
    const c = chaves.find((x) => x.provedor === p);
    if (!c) return [];
    const modelo = c.modelo ? `modelo ${seguro(nomeModelo(c.modelo))}` : 'modelo automático';
    const marca = p === preferido ? ' ⭐' : '';
    return [
      `${n + 1}. **${NOME_PROVEDOR[p]}**${marca} · ${modelo} · chave terminada em \`${c.resumo.final}\``,
    ];
  });
  linhas.push(
    preferido
      ? '*A estrela marca o preferido: ele é tentado primeiro, a não ser que tenha falhado há pouco.*'
      : '*Ordem automática: o mais rápido vem primeiro, e quem falhou há pouco vai para o fim.*',
  );
  linhas.push('*Estas chaves são só suas: o Oráculo usa cada uma só nas suas perguntas.*');
  return linhas.join('\n');
}

function lerProvedor(i: Interacao): NomeProvedor {
  const p = i.options.getString('provedor', true);
  if (!ehProvedor(p)) throw new ErroUsuario('Esse provedor não existe. Escolha um da lista.');
  return p;
}

function exigirOraculo(s: Servicos): void {
  if (!s.oraculo.disponivel) {
    throw new ErroUsuario(
      'O Oráculo está desligado neste bot porque falta a chave mestra na configuração do servidor onde o bot roda.',
    );
  }
}

async function mostrar(i: Interacao, s: Servicos, titulo: string, texto = ''): Promise<void> {
  await responder(i, {
    privado: true,
    embeds: [
      embed(titulo, COR.sucesso).setDescription(
        `${texto ? `${texto}\n\n` : ''}${descreverIa(i.user.id, s)}`,
      ),
    ],
  });
}

/** Testa a credencial (chave e, se houver, o modelo) e mostra os primeiros modelos da fila. */
async function testar(s: Servicos, provedor: NomeProvedor, cred: Credenciais): Promise<string[]> {
  const p = s.oraculo.criarProvedor(provedor, cred, cred.modelo ?? null);
  await p.testar();
  return p instanceof ProvedorAutomatico ? (await p.candidatos()).slice(0, 3) : [];
}

async function executar(i: Interacao, s: Servicos): Promise<void> {
  exigirOraculo(s);
  const eu = i.user.id;
  // A auditoria do servidor registra quem mexeu e em quê, nunca a chave.
  const registrar = (acao: string, detalhes: Record<string, unknown>) => {
    s.dados.auditoria.registrar({ guildId: i.guildId, usuarioId: eu, acao, detalhes });
  };
  const sub = i.options.getSubcommand();
  await adiar(i, true);

  if (sub === 'ver') {
    await mostrar(i, s, '🔮 Suas chaves de IA');
    return;
  }

  if (sub === 'preferido') {
    const escolha = i.options.getString('provedor', true);
    const provedor = escolha === AUTOMATICO ? null : ehProvedor(escolha) ? escolha : undefined;
    if (provedor === undefined)
      throw new ErroUsuario('Esse provedor não existe. Escolha um da lista.');
    if (provedor && !s.oraculo.credencialDe(eu, provedor)) {
      throw new ErroUsuario(
        `Cadastre primeiro a sua chave do ${NOME_PROVEDOR[provedor]} com \`/ia chave\`.`,
      );
    }
    s.oraculo.definirPreferido(eu, provedor);
    registrar('ia.preferido', { provedor });
    await mostrar(i, s, '🔮 Preferência salva');
    return;
  }

  if (sub === 'remover') {
    const escolha = i.options.getString('provedor', true);
    const alvo = escolha === TODAS ? TODAS : ehProvedor(escolha) ? escolha : undefined;
    if (!alvo) throw new ErroUsuario('Esse provedor não existe. Escolha um da lista.');
    const removeu = s.oraculo.removerChave(eu, alvo);
    if (!removeu) throw new ErroUsuario('Não havia chave sua para apagar.');
    registrar('ia.remover', { provedor: alvo });
    const restam = s.oraculo.chaves(eu).length;
    await mostrar(
      i,
      s,
      '🔮 Chave apagada',
      restam
        ? 'O Oráculo continua com as suas outras chaves.'
        : 'Sem nenhuma chave, o Oráculo não responde a você até cadastrar outra.',
    );
    return;
  }

  const provedor = lerProvedor(i);

  if (sub === 'modelo') {
    const atual = s.oraculo.credencialDe(eu, provedor);
    if (!atual) {
      throw new ErroUsuario(
        `Você não tem chave do ${NOME_PROVEDOR[provedor]}. Cadastre uma com \`/ia chave\`.`,
      );
    }
    const modelo = i.options.getString('modelo')?.trim() || null;
    const cred: Credenciais = { chave: atual.chave };
    if (atual.endpoint) cred.endpoint = atual.endpoint;
    if (modelo) cred.modelo = modelo;
    // Confere que o modelo existe para esta chave antes de salvar.
    if (modelo) await testar(s, provedor, cred);
    s.oraculo.guardarChave(eu, provedor, cred);
    registrar('ia.modelo', { provedor, modelo });
    await mostrar(
      i,
      s,
      '🔮 Modelo salvo',
      modelo
        ? `O ${NOME_PROVEDOR[provedor]} vai tentar **${seguro(nomeModelo(modelo))}** primeiro. Os outros modelos da chave ficam de reserva.`
        : `O ${NOME_PROVEDOR[provedor]} volta a escolher o modelo sozinho.`,
    );
    return;
  }

  // chave
  const chave = i.options.getString('chave', true).trim();
  if (!chave) throw new ErroUsuario('Informe a chave da API.');
  const endpoint = i.options.getString('endpoint')?.trim();
  if (provedor === 'azure' && !endpoint) {
    throw new ErroUsuario(
      'No Azure, informe também o endpoint do recurso. O nome do deployment no campo modelo é opcional.',
    );
  }
  const modelo = i.options.getString('modelo')?.trim();
  const cred: Credenciais = { chave };
  if (provedor === 'azure' && endpoint) cred.endpoint = endpoint;
  if (modelo) cred.modelo = modelo;

  // Testa antes de guardar: uma chave errada nunca fica salva.
  const fila = await testar(s, provedor, cred);
  s.oraculo.guardarChave(eu, provedor, cred);
  const preferido = i.options.getBoolean('preferido') ?? false;
  if (preferido) s.oraculo.definirPreferido(eu, provedor);
  registrar('ia.chave', {
    provedor,
    modelo: modelo ?? null,
    preferido,
    final: chave.slice(-4),
  });
  const ordemModelos = fila.length
    ? `Ordem dos modelos: ${fila.map((m) => seguro(nomeModelo(m))).join(' → ')}. Se um falhar, o Oráculo passa para o próximo.`
    : '';
  await mostrar(
    i,
    s,
    '🔮 Chave guardada',
    `Sua chave do **${NOME_PROVEDOR[provedor]}** foi testada e guardada cifrada (termina em \`${chave.slice(-4)}\`).\n${ordemModelos}`.trim(),
  );
}

export const iaCmd: Comando = {
  dados: dados.toJSON(),
  executar,

  /** Autocompletar de `/ia modelo`: os modelos que a chave da própria pessoa enxerga. */
  async autocompletar(i, s) {
    const provedor = i.options.getString('provedor');
    if (!ehProvedor(provedor)) {
      await i.respond([]);
      return;
    }
    const termo = i.options.getFocused().toLowerCase();
    const modelos = await s.oraculo.modelosDisponiveis(i.user.id, provedor);
    await i.respond(
      modelos
        .filter(
          (m) => m.toLowerCase().includes(termo) || nomeModelo(m).toLowerCase().includes(termo),
        )
        .slice(0, 25)
        .map((m) => ({ name: nomeModelo(m).slice(0, 100), value: m.slice(0, 100) })),
    );
  },
};
