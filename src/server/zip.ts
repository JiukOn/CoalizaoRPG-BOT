import { crc32, deflateRawSync } from 'node:zlib'

const LOCAL_HEADER = 0x04034b50
const CENTRAL_HEADER = 0x02014b50
const END_OF_DIRECTORY = 0x06054b50
const VERSION = 20
const UTF8_NAMES = 0x0800
const DEFLATE = 8

function dosDateTime(date: Date): [number, number] {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return [time, day]
}

export function createZip(files: { name: string, data: Buffer }[], date = new Date()): Buffer {
  const [time, day] = dosDateTime(date)
  const body: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0

  for (const { name, data } of files) {
    const path = Buffer.from(name.replaceAll('\\', '/'))
    const packed = deflateRawSync(data)
    const shared = Buffer.alloc(26)
    shared.writeUInt16LE(VERSION, 0)
    shared.writeUInt16LE(UTF8_NAMES, 2)
    shared.writeUInt16LE(DEFLATE, 4)
    shared.writeUInt16LE(time, 6)
    shared.writeUInt16LE(day, 8)
    shared.writeUInt32LE(crc32(data), 10)
    shared.writeUInt32LE(packed.length, 14)
    shared.writeUInt32LE(data.length, 18)
    shared.writeUInt16LE(path.length, 22)

    const local = Buffer.alloc(4)
    local.writeUInt32LE(LOCAL_HEADER)
    body.push(local, shared, path, packed)

    const central = Buffer.alloc(6)
    central.writeUInt32LE(CENTRAL_HEADER)
    central.writeUInt16LE(VERSION, 4)
    const place = Buffer.alloc(14)
    place.writeUInt32LE(offset, 10)
    directory.push(central, shared, place, path)
    offset += 30 + path.length + packed.length
  }

  const central = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(END_OF_DIRECTORY)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...body, central, end])
}
