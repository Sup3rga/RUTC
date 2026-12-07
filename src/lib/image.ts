/** Convertit une image importée en PNG sans aplatir son canal alpha. */
export function imageFileToPng(file: File, maxSide: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Le fichier sélectionné n’est pas une image.'))
      return
    }

    const objectUrl = URL.createObjectURL(file)
    const image = new Image()
    const cleanup = () => URL.revokeObjectURL(objectUrl)

    image.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d', { alpha: true })
        if (!context) throw new Error('Impossible de préparer l’image.')
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/png'))
      } catch (error) {
        reject(error)
      } finally {
        cleanup()
      }
    }

    image.onerror = () => {
      cleanup()
      reject(new Error('Image illisible.'))
    }
    image.src = objectUrl
  })
}
