interface Limits {
  maxWidth: number
  maxHeight: number
  quality: number
}

async function openPicture(file: File): Promise<HTMLImageElement> {
  const address = URL.createObjectURL(file)
  try {
    const picture = new Image()
    picture.src = address
    await picture.decode()
    return picture
  } finally {
    URL.revokeObjectURL(address)
  }
}

export async function shrinkPicture(file: File, { maxWidth, maxHeight, quality }: Limits): Promise<string> {
  const picture = await openPicture(file)
  const { naturalWidth, naturalHeight } = picture
  const scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(naturalWidth * scale)
  canvas.height = Math.round(naturalHeight * scale)
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
  const webp = canvas.toDataURL('image/webp', quality)
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality)
}
