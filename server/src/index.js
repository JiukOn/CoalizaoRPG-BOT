/* global process */
const [major, minor] = process.versions.node.split('.').map(Number)

if (major < 22 || (major === 22 && minor < 18)) {
  console.error(`O VTT precisa do Node 22.18 ou mais novo, e este computador tem o ${process.versions.node}.`)
  console.error('Baixe a versão LTS em https://nodejs.org e abra o VTT de novo.')
  process.exit(1)
}

await import('./app.js')
