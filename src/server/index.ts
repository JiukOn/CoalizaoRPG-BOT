const OLDEST = [22, 18]

const [major = 0, minor = 0] = process.versions.node.split('.').map(Number)

if (major < OLDEST[0]! || (major === OLDEST[0] && minor < OLDEST[1]!)) {
  console.error(`O VTT precisa do Node ${OLDEST.join('.')} ou mais novo, e este computador tem o ${process.versions.node}.`)
  console.error('Baixe a versão LTS em https://nodejs.org e abra o VTT de novo.')
  process.exit(2)
}

await import('./app.ts')
