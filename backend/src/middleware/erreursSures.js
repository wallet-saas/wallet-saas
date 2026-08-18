/**
 * Stamply — Filtre des messages d'erreur.
 *
 * Le code renvoyait le message d'erreur brut au client dans 124 endroits :
 * noms de tables, colonnes, contraintes Supabase, chemins de fichiers. C'est
 * la carte du système offerte à qui la demande, et c'est illisible pour un
 * commerçant de toute façon.
 *
 * Plutôt que de reprendre 124 blocs `catch` un par un — long, et on en oublie
 * un — on filtre à la sortie : toute réponse en 500 voit son message remplacé
 * par une phrase compréhensible. Le message d'origine part dans les journaux
 * Render, où il reste consultable pour le diagnostic.
 *
 * Les réponses 4xx ne sont pas touchées : « Email invalide », « PIN
 * incorrect », « Abonnement suspendu » sont écrites pour l'utilisateur et
 * doivent lui parvenir telles quelles.
 */

const MESSAGE_GENERIQUE = "Une erreur est survenue. Réessayez dans un instant.";

function erreursSures(req, res, next) {
  const jsonOrigine = res.json.bind(res);

  res.json = (corps) => {
    if (res.statusCode >= 500 && corps && typeof corps === 'object') {
      const detail = corps.error || corps.message;
      if (detail && typeof detail === 'string') {
        console.error(`[Erreur ${res.statusCode}] ${req.method} ${req.originalUrl} → ${detail}`);
      }
      const filtre = { ...corps, error: MESSAGE_GENERIQUE };
      // `details`, `stack` et `hint` viennent directement de Supabase ou de
      // Node : ils n'ont rien à faire dans une réponse HTTP.
      delete filtre.details;
      delete filtre.stack;
      delete filtre.hint;
      delete filtre.code;
      return jsonOrigine(filtre);
    }
    return jsonOrigine(corps);
  };

  next();
}

module.exports = { erreursSures, MESSAGE_GENERIQUE };
