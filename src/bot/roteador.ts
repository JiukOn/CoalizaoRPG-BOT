import { MessageFlags, type Interaction } from 'discord.js';
import { EFEMERO, SEP, type Comando } from './comando.ts';
import { mensagemDeErro } from './erros.ts';
import { LimiteUso } from './permissoes.ts';
import type { Servicos } from './servicos.ts';

const COMANDO_LENTO_MS = 2_000;

/** Liga as interações do Discord aos comandos, com limite de uso e tratamento de erros único. */
export function criarRoteador(comandos: readonly Comando[], s: Servicos) {
  const porNome = new Map(comandos.map((c) => [c.dados.name, c]));
  const porPrefixo = new Map(
    comandos.flatMap((c) => (c.botoes ? [[c.botoes.prefixo, c] as const] : [])),
  );
  const porFormulario = new Map(
    comandos.flatMap((c) => (c.formularios ? [[c.formularios.prefixo, c] as const] : [])),
  );
  const limite = new LimiteUso(8, 15_000);

  const avisarFalha = (erro: unknown) => {
    s.log.warn('não consegui responder', { erro });
  };

  async function tratar(interacao: Interaction): Promise<void> {
    // Só servidores (o bot não responde em DM) e com o servidor em cache.
    if (!interacao.inCachedGuild()) {
      if (interacao.isRepliable()) {
        await interacao
          .reply({ content: 'Os comandos só funcionam dentro de um servidor.', ...EFEMERO })
          .catch(avisarFalha);
      }
      return;
    }

    if (interacao.isAutocomplete()) {
      const cmd = porNome.get(interacao.commandName);
      try {
        await cmd?.autocompletar?.(interacao, s);
      } catch (erro) {
        s.log.debug('falha no autocompletar', { comando: interacao.commandName, erro });
        if (!interacao.responded) await interacao.respond([]).catch(() => undefined);
      }
      return;
    }

    if (!interacao.isChatInputCommand() && !interacao.isButton() && !interacao.isModalSubmit()) {
      return;
    }

    const espera = limite.usar(interacao.user.id);
    if (espera > 0) {
      await interacao
        .reply({
          content: `Muitos comandos seguidos. Espere ${Math.ceil(espera / 1000)} segundos e tente de novo.`,
          ...EFEMERO,
        })
        .catch(avisarFalha);
      return;
    }

    const nome = interacao.isChatInputCommand()
      ? interacao.commandName
      : (interacao.customId.split(SEP)[0] ?? '');
    const inicio = Date.now();
    try {
      if (interacao.isChatInputCommand()) {
        const cmd = porNome.get(nome);
        if (!cmd) return;
        await cmd.executar(interacao, s);
      } else if (interacao.isModalSubmit()) {
        await porFormulario.get(nome)?.formularios?.executar(interacao, s);
      } else {
        await porPrefixo.get(nome)?.botoes?.executar(interacao, s);
      }
      const ms = Date.now() - inicio;
      if (ms >= COMANDO_LENTO_MS && nome !== 'oraculo') {
        s.log.info('comando lento', { nome, guild: interacao.guildId, ms });
      } else s.log.debug('comando', { nome, guild: interacao.guildId, ms });
    } catch (erro) {
      const msg = mensagemDeErro(erro);
      if (msg.inesperado) {
        s.log.error('erro no comando', { nome, guild: interacao.guildId, erro });
      }
      const conteudo = { content: `⚠️ ${msg.texto}`, embeds: [], components: [] };
      try {
        const botaoEmMensagemPublica =
          interacao.isButton() && !interacao.message.flags.has(MessageFlags.Ephemeral);
        if (interacao.deferred && botaoEmMensagemPublica) {
          await interacao.followUp({ ...conteudo, ...EFEMERO });
        } else if (interacao.deferred || interacao.replied) await interacao.editReply(conteudo);
        else await interacao.reply({ ...conteudo, ...EFEMERO });
      } catch (erroResposta) {
        s.log.warn('não consegui responder com o erro', { nome, erro: erroResposta });
      }
    }
  }

  return {
    tratar,
    limpar: () => {
      limite.limpar();
    },
  };
}
