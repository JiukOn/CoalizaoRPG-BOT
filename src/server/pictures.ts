import { createHash } from 'node:crypto'
import type { Request, Response } from 'express'
import type { TableEntity } from './gameState.ts'

interface Picture {
  address: string
  type: string
  bytes: Buffer
}

const PICTURE = /^data:(image\/(?:png|jpeg|webp|gif|avif));base64,/
const ENTITY_PICTURES = ['avatar', 'tokenImage', 'imagePath']
const MAX_PICTURES = 300

export type Pictures = ReturnType<typeof createPictures>

export function createPictures() {
  const bySource = new Map<string, Picture>()
  const byAddress = new Map<string, Picture>()

  const keep = (source: string, picture: Picture) => {
    bySource.delete(source)
    bySource.set(source, picture)
    byAddress.set(picture.address, picture)
    if (bySource.size <= MAX_PICTURES) return
    const [oldest, forgotten] = bySource.entries().next().value!
    bySource.delete(oldest)
    byAddress.delete(forgotten.address)
  }

  const publish = (source: unknown): string | null => {
    if (typeof source !== 'string' || !source) return null
    const type = PICTURE.exec(source)?.[1]
    if (!type) return source
    let picture = bySource.get(source)
    if (!picture) {
      const bytes = Buffer.from(source.slice(source.indexOf(',') + 1), 'base64')
      picture = { address: `/api/map-image/${createHash('sha256').update(bytes).digest('hex')}`, type, bytes }
    }
    keep(source, picture)
    return picture.address
  }

  return {
    publish,
    find: (id: string) => byAddress.get(`/api/map-image/${id}`) ?? null,

    linkEntity<Shown extends Partial<TableEntity>>(entity: Shown): Shown {
      const pictured = ENTITY_PICTURES.filter(field => typeof entity[field] === 'string' && PICTURE.test(entity[field]))
      if (pictured.length === 0) return entity
      return { ...entity, ...Object.fromEntries(pictured.map(field => [field, publish(entity[field])])) }
    },
  }
}

export function answerPicture(find: Pictures['find']) {
  return (req: Request<{ id: string }>, res: Response) => {
    const picture = find(req.params.id)
    if (!picture) return res.status(404).json({ error: 'Esta imagem não está mais na mesa.' })
    return res
      .set({ 'Content-Type': picture.type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' })
      .send(picture.bytes)
  }
}
