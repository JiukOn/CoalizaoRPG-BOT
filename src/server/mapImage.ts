import { createHash } from 'node:crypto'
import type { Request, Response } from 'express'

interface MapImage {
  source: string
  address: string
  type: string
  bytes: Buffer
}

const PICTURE = /^data:(image\/(?:png|jpeg|webp|gif|avif));base64,/

export function createMapImage() {
  let current: MapImage | null = null

  return {
    publish(source: unknown): string | null {
      if (typeof source !== 'string' || !source) return null
      if (current?.source === source) return current.address
      const type = PICTURE.exec(source)?.[1]
      if (!type) return source
      const bytes = Buffer.from(source.slice(source.indexOf(',') + 1), 'base64')
      const id = createHash('sha256').update(bytes).digest('hex')
      current = { source, address: `/api/map-image/${id}`, type, bytes }
      return current.address
    },

    find(id: string): MapImage | null {
      return current?.address.endsWith(`/${id}`) ? current : null
    },
  }
}

export function answerMapImage(findImage: (id: string) => MapImage | null | undefined) {
  return (req: Request<{ id: string }>, res: Response) => {
    const image = findImage(req.params.id)
    if (!image) return res.status(404).json({ error: 'Esta imagem não está mais na mesa.' })
    return res
      .set({ 'Content-Type': image.type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' })
      .send(image.bytes)
  }
}
