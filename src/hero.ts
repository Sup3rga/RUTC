// Thème HeroUI v2 : couleurs de la marque RUTC (marine / or).
import { heroui } from '@heroui/react'

export default heroui({
  themes: {
    light: {
      colors: {
        background: '#f6f7fa',
        foreground: '#10162f',
        primary: { DEFAULT: '#141c3a', foreground: '#ffffff' },
        secondary: { DEFAULT: '#c8981a', foreground: '#10162f' },
        focus: '#c8981a',
      },
    },
  },
})
