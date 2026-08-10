/**
 * iconesTampon — dessins des pastilles de tampons.
 *
 * Les pastilles sont incrustées dans l'image de la carte, côté serveur. On ne
 * peut donc pas y écrire l'emoji choisi par le commerçant : afficher un emoji
 * dans une image demande une police emoji couleur, que l'hébergeur n'installe
 * pas. Un emoji manquant s'afficherait en carré vide sur la carte du client.
 *
 * Chaque emoji proposé dans le tableau de bord a donc son dessin vectoriel ici.
 * Un emoji inconnu retombe sur un simple disque — jamais sur un carré vide.
 *
 * Repère commun à tous les tracés : une grille de 24 × 24.
 */

const ICONES = {
  '⭐': 'M12 3.2l2.6 5.6 6 .8-4.4 4.2 1.1 6.1L12 17l-5.3 2.9 1.1-6.1L3.4 9.6l6-.8z',
  '☕': 'M5 7h11v6a5.5 5.5 0 0 1-11 0zm11 1.5h1.8a2.2 2.2 0 0 1 0 4.4H16zM4.5 20.5h12v1.6h-12z',
  '🍕': 'M12 3l8.5 15.5c-5.4 2.6-11.6 2.6-17 0zm0 5.4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm-3 5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm6 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  '🍔': 'M3.6 8.6C4.3 5.9 7.8 4 12 4s7.7 1.9 8.4 4.6zM3.4 10.6h17.2v2.1H3.4zm0 4.1h17.2c0 2.7-2.1 4.7-4.8 4.7H8.2c-2.7 0-4.8-2-4.8-4.7z',
  '🥐': 'M3.4 16.6c3-.9 5.2-3.1 6.1-6.1l1.7 5.1zM20.6 16.6l-7.8-1 1.7-5.1c.9 3 3.1 5.2 6.1 6.1zM10.4 16.9h3.2l-1.6-5.4zM12 5.2c2.4 0 4.4 1.6 5 3.8l-1.9.6a3.3 3.3 0 0 0-6.2 0l-1.9-.6c.6-2.2 2.6-3.8 5-3.8z',
  '💇': 'M6.4 3.6l7.4 10.6-1.5 2.2-1.4-2 1.4-2-5.9-8.8zm11.2 0l-4.4 6.6 1.2 1.8 4.7-7zM6.5 15.4a3.1 3.1 0 1 1 0 6.2 3.1 3.1 0 0 1 0-6.2zm0 1.8a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm11 -1.8a3.1 3.1 0 1 1 0 6.2 3.1 3.1 0 0 1 0-6.2zm0 1.8a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  '🐾': 'M12 12.4c2.7 0 5.4 2.6 5.4 5.1 0 1.7-1.3 2.8-3 2.8-.9 0-1.7-.4-2.4-.4s-1.5.4-2.4.4c-1.7 0-3-1.1-3-2.8 0-2.5 2.7-5.1 5.4-5.1zM6.3 6.4c1.2 0 2.1 1.3 2.1 2.9S7.5 12.2 6.3 12.2 4.2 10.9 4.2 9.3 5.1 6.4 6.3 6.4zm11.4 0c1.2 0 2.1 1.3 2.1 2.9s-.9 2.9-2.1 2.9-2.1-1.3-2.1-2.9.9-2.9 2.1-2.9zM10 3.4c1.1 0 2 1.2 2 2.7s-.9 2.7-2 2.7-2-1.2-2-2.7.9-2.7 2-2.7zm4 0c1.1 0 2 1.2 2 2.7s-.9 2.7-2 2.7-2-1.2-2-2.7.9-2.7 2-2.7z',
  '❤️': 'M12 20.6l-1.4-1.3C5.6 14.8 2.8 12.2 2.8 9a4.7 4.7 0 0 1 4.8-4.8c1.7 0 3.3.8 4.4 2.1a5.7 5.7 0 0 1 4.4-2.1A4.7 4.7 0 0 1 21.2 9c0 3.2-2.8 5.8-7.8 10.3z',
  '🎁': 'M3.4 11.4h17.2v9.2H3.4zm0-4.6h17.2v3.4H3.4zM11 3.2c1.4 0 2.4 1.5 1.4 3.2h-.9c-1.5 0-2.4-.7-2.4-1.6s.8-1.6 1.9-1.6zm2 0c1.1 0 1.9.7 1.9 1.6s-.9 1.6-2.4 1.6h-.9c-1-1.7 0-3.2 1.4-3.2zM11.1 6.8h1.8v13.8h-1.8z',
  '🌸': 'M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm0-7c1.7 0 3 1.4 3 3.1 0 .7-.2 1.3-.6 1.8a4 4 0 0 0-4.8 0A3.1 3.1 0 0 1 12 3zm8.6 6.2c.5 1.6-.3 3.4-1.9 3.9-.6.2-1.3.2-1.9 0a4 4 0 0 0-1.5-4.5 3.1 3.1 0 0 1 5.3.6zM17.3 19.4c-1.4 1-3.3.7-4.3-.7-.4-.5-.6-1.2-.6-1.8a4 4 0 0 0 3.8-2.8 3.1 3.1 0 0 1 1.1 5.3zM6.7 19.4a3.1 3.1 0 0 1 1.1-5.3 4 4 0 0 0 3.8 2.8c0 .6-.2 1.3-.6 1.8-1 1.4-2.9 1.7-4.3.7zM3.4 9.2a3.1 3.1 0 0 1 5.3-.6 4 4 0 0 0-1.5 4.5c-.6.2-1.3.2-1.9 0-1.6-.5-2.4-2.3-1.9-3.9z',
  '💊': 'M14.6 3.9a5.1 5.1 0 0 1 7.2 7.2l-3.6 3.6-7.2-7.2zM9.4 9.1l7.2 7.2-3.6 3.6a5.1 5.1 0 0 1-7.2-7.2z',
  '🥖': 'M4.6 15.4L15.4 4.6a3.6 3.6 0 0 1 5 5L9.6 20.4a3.6 3.6 0 0 1-5-5zm4-1.2l1.4 1.4 1.6-1.6-1.4-1.4zm3.2-3.2l1.4 1.4 1.6-1.6-1.4-1.4z',
};

/** Le disque plein, utilisé quand l'emoji choisi n'a pas de dessin. */
const ICONE_PAR_DEFAUT = 'M12 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z';

/** Emojis proposés dans le tableau de bord, dans l'ordre d'affichage. */
const EMOJIS_DISPONIBLES = Object.keys(ICONES);

function traceIcone(emoji) {
  return ICONES[emoji] || ICONE_PAR_DEFAUT;
}

module.exports = { traceIcone, EMOJIS_DISPONIBLES, ICONE_PAR_DEFAUT };
