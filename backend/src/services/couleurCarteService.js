/**
 * couleurCarteService — les couleurs de la carte, calculées à un seul endroit.
 *
 * Le tableau de bord, le pass Apple et la carte Google doivent afficher la même
 * chose. Tant que chacun décidait de son côté quelle couleur appliquer, le
 * commerçant dessinait une carte verte et son client recevait une carte noire.
 * Tout passe désormais par ce fichier.
 */

const COULEUR_CARTE_DEFAUT = '#6366f1';

/**
 * Traduit une couleur au format accepté par Apple.
 *
 * PassKit n'accepte que « rgb(r, g, b) ». Une valeur hexadécimale rend le pass
 * invalide : iOS le rejette sans explication et Safari affiche « ne peut pas
 * télécharger ce fichier ». Le tableau de bord produit de l'hexadécimal — la
 * traduction est donc obligatoire, jamais optionnelle.
 */
function versRgbApple(valeur, defaut = 'rgb(99, 102, 241)') {
  const rvb = versRvb(valeur);
  if (!rvb) return defaut;
  return `rgb(${rvb.r}, ${rvb.v}, ${rvb.b})`;
}

/** Décompose une couleur (#rgb, #rrggbb ou rgb(...)) en composantes. */
function versRvb(valeur) {
  if (!valeur || typeof valeur !== 'string') return null;
  const texte = valeur.trim();

  const rgb = texte.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);
  if (rgb) {
    return { r: Number(rgb[1]), v: Number(rgb[2]), b: Number(rgb[3]) };
  }

  const hex = texte.replace('#', '');
  const complet = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(complet)) return null;

  return {
    r: parseInt(complet.slice(0, 2), 16),
    v: parseInt(complet.slice(2, 4), 16),
    b: parseInt(complet.slice(4, 6), 16),
  };
}

/**
 * Luminance perçue (0 = noir, 1 = blanc), pondérée comme l'œil humain.
 */
function luminance(couleur) {
  const rvb = versRvb(couleur);
  if (!rvb) return 0;
  return (0.299 * rvb.r + 0.587 * rvb.v + 0.114 * rvb.b) / 255;
}

/**
 * Couleur de texte lisible sur un fond donné.
 *
 * Le commerçant peut imposer sa couleur de texte, mais par défaut on la déduit
 * du fond : c'est la seule façon de garantir qu'aucun client ne reçoive une
 * carte dont le texte est invisible — le cas s'est produit avec un fond noir
 * et un texte bleu nuit, tous deux issus de valeurs par défaut.
 */
function couleurTexteLisible(couleurFond, couleurChoisie, automatique = true) {
  if (automatique === false && versRvb(couleurChoisie)) return couleurChoisie.trim();
  return luminance(couleurFond) > 0.6 ? '#1a1a1a' : '#ffffff';
}

/** Couleur de fond de la carte, avec repli si la valeur enregistrée est inutilisable. */
function couleurFondCarte(commercant) {
  const valeur = commercant?.carte_couleur_primaire;
  return versRvb(valeur) ? valeur.trim() : COULEUR_CARTE_DEFAUT;
}

module.exports = {
  COULEUR_CARTE_DEFAUT,
  versRgbApple,
  versRvb,
  luminance,
  couleurTexteLisible,
  couleurFondCarte,
};
