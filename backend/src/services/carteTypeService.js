/**
 * carteTypeService — Système de fidélité multi-types.
 *
 * 7 types de cartes au choix du commerçant (commercants.carte_type) :
 *   points | tampons | cashback | remise | carte_cadeau | membre | coupon
 *
 * La config par type est dans commercants.carte_type_config (JSONB),
 * fusionnée avec les valeurs par défaut ci-dessous.
 *
 * Deux fonctions clés :
 *  - applyScan()     : logique métier d'un scan (pure, testable)
 *  - displayFields() : ce qui s'affiche sur le pass (Apple + Google)
 */

const TYPES = {
  points: {
    nom: 'Carte de points',
    defaults: {
      points_par_euro: 1,          // 1€ dépensé = X points
      points_recompense: 100,      // palier de récompense
      recompense_desc: 'une récompense offerte',
    },
  },
  tampons: {
    nom: 'Carte à tampons',
    defaults: {
      tampons_requis: 10,
      tampon_emoji: '⭐',
      recompense_desc: 'une récompense offerte',
    },
  },
  cashback: {
    nom: 'Carte de cashback',
    defaults: {
      cashback_pourcent: 5,        // % du montant crédité en cagnotte
    },
  },
  remise: {
    nom: 'Carte de remise à paliers',
    defaults: {
      paliers: [
        { seuil: 0,   nom: 'Bronze', remise: 0 },
        { seuil: 200, nom: 'Argent', remise: 5 },
        { seuil: 500, nom: 'Or',     remise: 10 },
      ],
    },
  },
  carte_cadeau: {
    nom: 'Carte cadeau',
    defaults: {},
  },
  membre: {
    nom: 'Carte de membre',
    defaults: {
      statut_defaut: 'Membre',
    },
  },
  coupon: {
    nom: 'Coupon rabais numérique',
    defaults: {
      offre: '-10% sur votre première commande',
      type_apres_usage: 'tampons', // le coupon se transforme en carte fidélité après usage
    },
  },
};

const TYPES_AVEC_MONTANT = ['points', 'cashback', 'remise', 'carte_cadeau'];

/** Type effectif d'une carte : un coupon utilisé devient la carte cible. */
function typeEffectif(carteType, config, carte) {
  if (carteType === 'coupon' && carte?.coupon_utilise) {
    return config.type_apres_usage || 'tampons';
  }
  return carteType;
}

/** Retourne { type, config } fusionnés avec les défauts. */
function getTypeConfig(commercant) {
  const type = TYPES[commercant?.carte_type] ? commercant.carte_type : 'tampons';
  const defaults = TYPES[type].defaults;
  const custom = commercant?.carte_type_config || {};
  const config = { ...defaults, ...custom };
  // Rétro-compat : l'ancien champ points_recompense du commerçant reste prioritaire s'il existe
  if (type === 'points' && commercant?.points_recompense && !custom.points_recompense) {
    config.points_recompense = commercant.points_recompense;
  }
  if (type === 'tampons' && commercant?.points_recompense && !custom.tampons_requis) {
    config.tampons_requis = commercant.points_recompense;
  }
  return { type, config };
}

function palierActuel(paliers, totalDepense) {
  const tries = [...(paliers || [])].sort((a, b) => a.seuil - b.seuil);
  let courant = tries[0] || { seuil: 0, nom: 'Bronze', remise: 0 };
  for (const p of tries) {
    if ((totalDepense || 0) >= p.seuil) courant = p;
  }
  return courant;
}

/**
 * Applique un scan selon le type de carte. Fonction PURE (aucun accès DB).
 *
 * @param {object} p
 * @param {string} p.type      Type de carte du commerçant
 * @param {object} p.config    Config fusionnée (getTypeConfig)
 * @param {object} p.carte     Ligne cartes actuelle (points, solde, total_depense, coupon_utilise, visites)
 * @param {object} p.params    Entrées du commerçant au scan :
 *                             { montant?: number, quantite?: number, action?: 'scan'|'debit'|'credit'|'utiliser'|'recompense' }
 * @returns {{ ok: boolean, error?: string, updates?: object, resume?: string, notif?: string }}
 */
function applyScan({ type: carteType, config, carte, params = {} }) {
  const type = typeEffectif(carteType, config, carte);
  const action = params.action || 'scan';
  const montant = params.montant !== undefined ? parseFloat(params.montant) : undefined;
  const now = new Date().toISOString();
  const base = { last_visit_at: now, updated_at: now, visites: (carte.visites || 0) + 1 };

  const montantRequis = () => {
    if (montant === undefined || isNaN(montant) || montant <= 0) {
      return { ok: false, error: 'Montant de l\'achat requis (en €).' };
    }
    return null;
  };

  switch (type) {
    case 'points': {
      if (action === 'recompense') {
        const seuil = config.points_recompense;
        if ((carte.points || 0) < seuil) return { ok: false, error: `Il faut ${seuil} points pour utiliser la récompense.` };
        const points = (carte.points || 0) - seuil;
        return { ok: true, updates: { ...base, points }, resume: `Récompense utilisée (-${seuil} pts)`, notif: `🎁 Récompense utilisée ! Il vous reste ${points} points.` };
      }
      const err = montantRequis(); if (err) return err;
      const gain = Math.round(montant * (config.points_par_euro || 1));
      const points = (carte.points || 0) + gain;
      const seuil = config.points_recompense;
      const recompense = points >= seuil ? ` 🎁 Récompense disponible !` : '';
      return { ok: true, updates: { ...base, points }, resume: `+${gain} pts (${montant.toFixed(2)}€)`, notif: `+${gain} points ! Total : ${points} pts.${recompense}` };
    }

    case 'tampons': {
      if (action === 'recompense') {
        const requis = config.tampons_requis;
        if ((carte.points || 0) < requis) return { ok: false, error: `Il faut ${requis} tampons pour la récompense.` };
        const points = (carte.points || 0) - requis;
        return { ok: true, updates: { ...base, points }, resume: `Récompense utilisée (-${requis} tampons)`, notif: `🎁 Récompense utilisée ! Tampons restants : ${points}.` };
      }
      const quantite = Math.max(1, parseInt(params.quantite || 1));
      const points = (carte.points || 0) + quantite;
      const requis = config.tampons_requis;
      const emoji = config.tampon_emoji || '⭐';
      const recompense = points >= requis ? ` 🎁 Récompense disponible !` : '';
      return { ok: true, updates: { ...base, points }, resume: `+${quantite} tampon${quantite > 1 ? 's' : ''}`, notif: `${emoji} +${quantite} tampon${quantite > 1 ? 's' : ''} ! ${points}/${requis}.${recompense}` };
    }

    case 'cashback': {
      if (action === 'debit') {
        const err = montantRequis(); if (err) return err;
        if ((carte.solde || 0) < montant) return { ok: false, error: `Solde insuffisant (${(carte.solde || 0).toFixed(2)}€).` };
        const solde = Math.round(((carte.solde || 0) - montant) * 100) / 100;
        return { ok: true, updates: { ...base, solde }, resume: `-${montant.toFixed(2)}€ utilisés`, notif: `💶 ${montant.toFixed(2)}€ utilisés. Cagnotte : ${solde.toFixed(2)}€.` };
      }
      const err = montantRequis(); if (err) return err;
      const gain = Math.round(montant * (config.cashback_pourcent || 5)) / 100;
      const solde = Math.round(((carte.solde || 0) + gain) * 100) / 100;
      return { ok: true, updates: { ...base, solde }, resume: `+${gain.toFixed(2)}€ de cashback`, notif: `💶 +${gain.toFixed(2)}€ de cashback ! Cagnotte : ${solde.toFixed(2)}€.` };
    }

    case 'remise': {
      const err = montantRequis(); if (err) return err;
      const total = Math.round(((carte.total_depense || 0) + montant) * 100) / 100;
      const avant = palierActuel(config.paliers, carte.total_depense);
      const apres = palierActuel(config.paliers, total);
      const changement = apres.nom !== avant.nom ? ` 🎉 Nouveau statut : ${apres.nom} (-${apres.remise}%) !` : '';
      return { ok: true, updates: { ...base, total_depense: total, statut_palier: apres.nom }, resume: `+${montant.toFixed(2)}€ (statut ${apres.nom})`, notif: `Statut ${apres.nom} — remise ${apres.remise}%.${changement}` };
    }

    case 'carte_cadeau': {
      const err = montantRequis(); if (err) return err;
      if (action === 'credit') {
        const solde = Math.round(((carte.solde || 0) + montant) * 100) / 100;
        return { ok: true, updates: { ...base, solde }, resume: `+${montant.toFixed(2)}€ crédités`, notif: `🎁 Carte rechargée de ${montant.toFixed(2)}€. Solde : ${solde.toFixed(2)}€.` };
      }
      // défaut : débit (paiement en caisse)
      if ((carte.solde || 0) < montant) return { ok: false, error: `Solde insuffisant (${(carte.solde || 0).toFixed(2)}€).` };
      const solde = Math.round(((carte.solde || 0) - montant) * 100) / 100;
      return { ok: true, updates: { ...base, solde }, resume: `-${montant.toFixed(2)}€ débités`, notif: `💳 ${montant.toFixed(2)}€ débités. Solde restant : ${solde.toFixed(2)}€.` };
    }

    case 'membre': {
      return { ok: true, updates: { ...base }, resume: 'Visite enregistrée', notif: `Visite enregistrée — à bientôt ! 👋` };
    }

    case 'coupon': {
      if (carte.coupon_utilise) {
        return { ok: false, error: 'Coupon déjà utilisé.' };
      }
      // Utiliser le coupon → il se transforme en carte de fidélité (type_apres_usage)
      return { ok: true, updates: { ...base, coupon_utilise: true, points: 0 }, resume: `Coupon "${config.offre}" validé`, notif: `✅ Coupon utilisé : ${config.offre}. Votre carte de fidélité est activée !` };
    }

    default:
      return { ok: false, error: `Type de carte inconnu : ${type}` };
  }
}

/**
 * Champs d'affichage de la carte, pour Apple comme pour Google.
 *
 * La carte a toujours la même structure, quel que soit le programme :
 *   - en-tête      : le compteur principal, en haut à droite du logo
 *   - bandeau      : l'image du commerce, avec les pastilles s'il y a des tampons
 *   - gauche/droite: deux informations sous le bandeau
 *   - code         : le QR en bas
 *
 * Le commerçant choisit son logo, sa photo et sa couleur. Les textes, eux,
 * restent toujours à la même place : c'est ce qui rend la carte lisible en
 * trois secondes au comptoir.
 */
function displayFields({ type: carteType, config, carte, commercant }) {
  const type = typeEffectif(carteType, config, carte);
  const points = carte?.points || 0;
  const prenom = (carte?.client_nom || '').trim().split(/\s+/)[0] || 'Client';
  // Format français, avec séparateur de milliers : « 1 250,00 € ». Sur une
  // carte lue en trois secondes, « 125000 » et « 1 250,00 » ne se valent pas.
  const euros = (n) => {
    const [entier, decimales] = (Number(n) || 0).toFixed(2).split('.');
    return `${entier.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')},${decimales} €`;
  };

  // Le commerçant peut réécrire les libellés affichés sur sa carte.
  // S'il ne saisit rien, on garde le libellé par défaut du programme choisi.
  const perso = (defaut, cle) => (config?.[cle] || '').trim() || defaut;

  // Base commune : tout ce que chaque programme n'a pas besoin de redéfinir.
  const carteBase = {
    header_label: '', header_value: '', header_change: '%@',
    gauche_label: 'PRÉNOM', gauche_value: prenom,
    droite_label: '', droite_value: '',
    tampons: null,
    programme: '',
  };

  let specifique;

  switch (type) {
    case 'points': {
      const seuil = config.points_recompense || 100;
      const restants = Math.max(seuil - points, 0);
      specifique = {
        header_label: perso('POINTS', 'label_principal'),
        header_value: String(points),
        header_change: 'Vous avez %@ points !',
        droite_label: perso('POUR CADEAU SUIVANT', 'label_secondaire'),
        droite_value: restants > 0 ? String(restants) : 'Cadeau disponible 🎁',
        programme: `Cumulez ${config.points_par_euro} point${config.points_par_euro > 1 ? 's' : ''} par euro dépensé. ${seuil} points = ${config.recompense_desc}.`,
      };
      break;
    }

    case 'tampons': {
      const requis = config.tampons_requis || 10;
      const restants = Math.max(requis - points, 0);
      const disponibles = Math.floor(points / requis);
      specifique = {
        // Pas d'en-tête : les pastilles du bandeau disent déjà où en est le client.
        header_change: 'Vos tampons : %@',
        gauche_label: perso("TAMPONS JUSQU'À LA RÉCOMPENSE", 'label_principal'),
        gauche_value: restants > 0 ? `${restants} tampon${restants > 1 ? 's' : ''}` : 'Récompense disponible 🎉',
        droite_label: perso('RÉCOMPENSES DISPONIBLES', 'label_secondaire'),
        droite_value: `${disponibles} récompense${disponibles > 1 ? 's' : ''}`,
        tampons: { requis, acquis: Math.min(points, requis), emoji: config.tampon_emoji || '⭐' },
        programme: `1 visite = 1 tampon. ${requis} tampons = ${config.recompense_desc}.`,
      };
      break;
    }

    case 'cashback':
      specifique = {
        header_label: perso('CAGNOTTE', 'label_principal'),
        header_value: euros(carte?.solde),
        header_change: 'Cagnotte : %@',
        droite_label: perso('CASHBACK', 'label_secondaire'),
        droite_value: `${config.cashback_pourcent} %`,
        programme: `${config.cashback_pourcent}% de chaque achat est crédité sur votre cagnotte, utilisable en caisse.`,
      };
      break;

    case 'remise': {
      const palier = palierActuel(config.paliers, carte?.total_depense);
      const prochain = (config.paliers || [])
        .filter(p => p.seuil > (carte?.total_depense || 0))
        .sort((a, b) => a.seuil - b.seuil)[0];
      specifique = {
        header_label: perso('CUMUL', 'label_principal'),
        header_value: euros(carte?.total_depense),
        header_change: 'Cumul : %@',
        droite_label: perso('STATUT', 'label_secondaire'),
        droite_value: carte?.statut_palier || palier.nom,
        programme: `Votre remise augmente avec vos achats cumulés : ${(config.paliers || []).map(p => `${p.nom} (-${p.remise}%) dès ${p.seuil}€`).join(', ')}.${prochain ? ` Prochain palier : ${prochain.nom} à ${prochain.seuil}€.` : ''}`,
      };
      break;
    }

    case 'carte_cadeau':
      specifique = {
        header_label: perso('SOLDE', 'label_principal'),
        header_value: euros(carte?.solde),
        header_change: 'Solde : %@',
        droite_label: perso('CARTE CADEAU', 'label_secondaire'),
        droite_value: commercant?.nom_enseigne || 'Valable en caisse',
        programme: `Carte cadeau utilisable en caisse chez ${commercant?.nom_enseigne || 'votre commerce'}, en une ou plusieurs fois.`,
      };
      break;

    case 'membre':
      specifique = {
        header_label: perso('STATUT', 'label_principal'),
        header_value: config.statut_defaut || 'Membre',
        header_change: 'Votre statut : %@',
        droite_label: perso('VISITES', 'label_secondaire'),
        droite_value: String(carte?.visites || 0),
        programme: `Carte de membre ${commercant?.nom_enseigne || ''} — présentez-la à chaque visite.`,
      };
      break;

    case 'coupon':
      specifique = {
        // Pas d'en-tête : l'offre doit occuper toute la largeur pour rester lisible.
        header_change: '%@',
        droite_label: perso('OFFRE', 'label_secondaire'),
        droite_value: config.offre,
        programme: `Présentez ce coupon en caisse pour profiter de l'offre : ${config.offre}. Après utilisation, il devient votre carte de fidélité.`,
      };
      break;

    default:
      specifique = {
        header_label: perso('POINTS', 'label_principal'),
        header_value: String(points),
        header_change: 'Vous avez %@ points !',
        droite_label: perso('FIDÉLITÉ', 'label_secondaire'),
        droite_value: '',
      };
  }

  const champs = { ...carteBase, ...specifique };

  // Google Wallet n'affiche que deux compteurs. On lui donne l'en-tête quand il
  // existe, sinon l'information de gauche : jamais un libellé vide.
  champs.second_label = champs.droite_label;
  champs.second_value = champs.droite_value;
  if (!champs.header_value) {
    champs.header_label = champs.gauche_label;
    champs.header_value = champs.gauche_value;
    champs.header_absent = true;
  }

  return champs;
}

module.exports = { TYPES, TYPES_AVEC_MONTANT, getTypeConfig, applyScan, displayFields, typeEffectif, palierActuel };
