import { listarPendencias, validarTodos } from '../src/core/data/catalog.ts';

for (const p of listarPendencias()) console.warn(`aviso — ${p.arquivo}: ${p.mensagem}`);

const problemas = validarTodos();

if (problemas.length === 0) {
  console.log('Dados do jogo válidos.');
} else {
  for (const p of problemas) console.error(`${p.arquivo}: ${p.mensagem}`);
  console.error(`\n${problemas.length} problema(s) encontrado(s).`);
  process.exitCode = 1;
}
