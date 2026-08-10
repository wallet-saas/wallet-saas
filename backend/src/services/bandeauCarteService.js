/**
 * bandeauCarteService — le bandeau illustré de la carte.
 *
 * Apple appelle ça le « strip » : une bande d'image large, sous le logo, qui
 * occupe le haut de la carte. C'est l'élément qui donne son allure à la carte.
 * Sur un programme à tampons, les pastilles y sont incrustées, comme sur une
 * carte papier.
 *
 * Dimensions imposées par Apple, en points d'écran :
 *   375 × 123 (@1x), 750 × 246 (@2x), 1125 × 369 (@3x)
 */

const { traceIcone } = require('./iconesTampon');
const { versRvb, luminance } = require('./couleurCarteService');

const LARGEUR = 375;
const HAUTEUR = 123;

/**
 * Construit le SVG de la rangée de pastilles.
 *
 * Au-delà de cinq tampons on passe sur deux rangées : une seule rangée de dix
 * pastilles donne des ronds trop petits pour être lisibles au comptoir.
 */
function svgPastilles({ requis, acquis, emoji, couleurFond }) {
  const nombre = Math.max(1, Math.min(requis || 10, 20));
  const obtenus = Math.max(0, Math.min(acquis || 0, nombre));
  const rangees = nombre > 5 ? 2 : 1;
  const parRangee = Math.ceil(nombre / rangees);

  const diametre = Math.min(52, Math.floor((LARGEUR - 24) / parRangee) - 6);
  const rayon = diametre / 2;
  const espace = (LARGEUR - parRangee * diametre) / (parRangee + 1);
  const hauteurBloc = rangees * diametre + (rangees - 1) * 8;
  const hautDepart = (HAUTEUR - hauteurBloc) / 2;

  const trace = traceIcone(emoji);
  // Le dessin est repris dans la couleur du commerce sur les pastilles
  // obtenues. Si cette couleur est trop claire, il disparaîtrait sur le blanc
  // de la pastille : on bascule alors sur un gris foncé.
  const encre = luminance(couleurFond) < 0.75 ? couleurFond : '#333333';

  let contenu = '';
  for (let i = 0; i < nombre; i++) {
    const rangee = Math.floor(i / parRangee);
    const colonne = i % parRangee;
    const cx = espace + colonne * (diametre + espace) + rayon;
    const cy = hautDepart + rangee * (diametre + 8) + rayon;
    const rempli = i < obtenus;

    // Pastille obtenue : disque plein et net. Pastille à venir : translucide,
    // pour qu'on voie d'un coup d'œil ce qu'il reste à faire.
    contenu += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(rayon - 1).toFixed(1)}"
      fill="${rempli ? 'rgba(255,255,255,0.96)' : 'rgba(255,255,255,0.28)'}"
      stroke="${rempli ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0.65)'}" stroke-width="2"/>`;

    const echelle = (diametre * 0.62) / 24;
    const dx = cx - (24 * echelle) / 2;
    const dy = cy - (24 * echelle) / 2;
    contenu += `<g transform="translate(${dx.toFixed(1)},${dy.toFixed(1)}) scale(${echelle.toFixed(3)})">
      <path d="${trace}" fill="${rempli ? encre : 'rgba(120,120,120,0.75)'}"/>
    </g>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGEUR}" height="${HAUTEUR}">${contenu}</svg>`;
}

/** Fond uni légèrement contrasté, quand le commerçant n'a pas mis de photo. */
function svgFondUni(couleurFond) {
  const rvb = versRvb(couleurFond) || { r: 99, v: 102, b: 241 };
  const clair = luminance(couleurFond) > 0.6;
  const ecart = clair ? -18 : 26;
  const borne = (n) => Math.max(0, Math.min(255, n + ecart));
  const teinte = `rgb(${borne(rvb.r)},${borne(rvb.v)},${borne(rvb.b)})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGEUR}" height="${HAUTEUR}">
    <rect width="${LARGEUR}" height="${HAUTEUR}" fill="${teinte}"/></svg>`;
}

/**
 * Écrit strip.png, strip@2x.png et strip@3x.png dans le dossier du pass.
 *
 * @returns {boolean} true si le bandeau a bien été écrit
 */
async function ecrireBandeau({ sharp, dossier, photoBuffer, couleurFond, couleurTexte, tampons }) {
  const path = require('path');

  // Sans photo ET sans tampons, il n'y a rien à montrer : pas de bandeau, la
  // carte reste sobre plutôt que d'afficher une bande vide.
  if (!photoBuffer && !tampons) return false;

  const base = photoBuffer
    ? sharp(photoBuffer).resize(LARGEUR, HAUTEUR, { fit: 'cover', position: 'centre' })
    : sharp(Buffer.from(svgFondUni(couleurFond)));

  let composite = base;
  if (tampons) {
    const pastilles = Buffer.from(svgPastilles({ ...tampons, couleurFond }));
    composite = base.composite([{ input: pastilles, top: 0, left: 0 }]);
  }

  const bandeau = await composite.png().toBuffer();

  for (const [suffixe, facteur] of [['', 1], ['@2x', 2], ['@3x', 3]]) {
    await sharp(bandeau)
      .resize(LARGEUR * facteur, HAUTEUR * facteur, { fit: 'fill' })
      .png()
      .toFile(path.join(dossier, `strip${suffixe}.png`));
  }

  return true;
}

module.exports = { ecrireBandeau, LARGEUR, HAUTEUR };
