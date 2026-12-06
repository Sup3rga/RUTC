/** Texte -> nom de fichier : « Coupe d'été » -> « coupe-d-ete ». */
export const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'competition'
