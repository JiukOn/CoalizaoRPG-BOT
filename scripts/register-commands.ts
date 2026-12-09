/**
 * Registra os slash commands no Discord.
 * Com DISCORD_GUILD_ID: só naquele servidor (aparece na hora, bom para testar).
 * Sem: globalmente (pode levar até 1 h para aparecer em todos os servidores).
 * Uso: npm run commands:register [-- --global]
 */
import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { COMANDOS } from '../src/bot/comandos/index.ts';
import { carregarEnv } from '../src/config/env.ts';

const env = carregarEnv();
const global = process.argv.includes('--global') || env.DISCORD_GUILD_ID === undefined;
const rest = new REST().setToken(env.DISCORD_TOKEN);
const corpo = COMANDOS.map((c) => c.dados);

const rota = global
  ? Routes.applicationCommands(env.DISCORD_APPLICATION_ID)
  : Routes.applicationGuildCommands(env.DISCORD_APPLICATION_ID, env.DISCORD_GUILD_ID ?? '');

const registrados = (await rest.put(rota, { body: corpo })) as unknown[];
console.log(
  `${registrados.length} comandos registrados ${global ? 'globalmente' : `no servidor ${env.DISCORD_GUILD_ID ?? ''}`}.`,
);
