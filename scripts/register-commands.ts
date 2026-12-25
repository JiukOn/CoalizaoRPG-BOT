/**
 * Registra os slash commands no Discord.
 * Com DISCORD_GUILD_ID: só naquele servidor (aparece na hora, bom para testar).
 * Sem: globalmente (pode levar até 1 h para aparecer em todos os servidores).
 * Uso: npm run commands:register [-- --global]
 */
import 'dotenv/config';
import { REST } from 'discord.js';
import { registrarComandos } from '../src/bot/registro.ts';
import { carregarEnv } from '../src/config/env.ts';

const env = carregarEnv();
const servidor = process.argv.includes('--global') ? undefined : env.DISCORD_GUILD_ID;
const total = await registrarComandos(
  new REST().setToken(env.DISCORD_TOKEN),
  env.DISCORD_APPLICATION_ID,
  servidor,
);
console.log(`${total} comandos registrados ${servidor ? 'no servidor principal' : 'globalmente'}.`);
