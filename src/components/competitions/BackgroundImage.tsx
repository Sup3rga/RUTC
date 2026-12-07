import { Button } from '@heroui/react'
import { backgroundImageStore } from '@/lib/store'
import Section from '@/components/common/Section'
import { imageFileToPng } from '@/lib/image'

/** Image de fond et image d'entête de l'écran de présentation, avec aperçu après sélection. */
export default function BackgroundImage() {
  const { backgroundImage, headerImage } = backgroundImageStore.use()

  const pick = (type: 'background' | 'header') => async (file?: File) => {
    if (!file) return
    try {
      // Toutes les images importées sont stockées en PNG pour préserver la transparence.
      const imageData = await imageFileToPng(file, 1920)
      backgroundImageStore.set((b) => {
        if (type === 'background') b.backgroundImage = imageData
        else b.headerImage = imageData
      })
    } catch (error) {
      alert(error instanceof Error ? error.message : "Impossible d'importer cette image.")
    }
  }

  const remove = (type: 'background' | 'header') => () =>
    backgroundImageStore.set((b) => {
      if (type === 'background') b.backgroundImage = ''
      else b.headerImage = ''
    })

  return (
    <>
      <Section title="Image de fond de la présentation">
        <input type="file" accept="image/*" className="text-sm" onChange={(e) => { void pick('background')(e.target.files?.[0]); e.target.value = '' }} />
        {backgroundImage ? (
          <div className="grid gap-3">
            <img src={backgroundImage} alt="Aperçu du fond de présentation" className="max-h-64 w-fit rounded-lg border border-divider object-contain" />
            <div><Button color="danger" variant="flat" onPress={remove('background')}>Retirer l'image de fond</Button></div>
          </div>
        ) : (
          <p className="text-default-500">Aucune image de fond choisie.</p>
        )}
      </Section>

      <Section title="Image d'entête des impressions">
        <p className="text-sm text-default-500">Cette image s'affiche en haut du planning, des résultats du jour et des pools imprimés.</p>
        <input type="file" accept="image/*" className="text-sm" onChange={(e) => { void pick('header')(e.target.files?.[0]); e.target.value = '' }} />
        {headerImage ? (
          <div className="grid gap-3">
            <img src={headerImage} alt="Aperçu de l'entête" className="max-h-40 w-fit rounded-lg border border-divider object-contain" />
            <div><Button color="danger" variant="flat" onPress={remove('header')}>Retirer l'entête</Button></div>
          </div>
        ) : (
          <p className="text-default-500">Aucune image d'entête choisie.</p>
        )}
      </Section>
    </>
  )
}
