/**
 * Stamply — Accès à la console d'administration.
 *
 * Un seul chemin d'entrée : le jeton délivré par POST /api/admin/login.
 * L'ancien middleware acceptait aussi un en-tête X-Admin-Key dont la valeur
 * par défaut figurait dans le dépôt — n'importe quel lecteur du code entrait.
 * Il n'y a plus de repli : sans jeton signé portant le rôle « admin », c'est non.
 */

const jwt = require('jsonwebtoken');

function adminAuth(req, res, next) {
  const enTete = req.headers.authorization;
  if (!enTete) {
    return res.status(401).json({ success: false, error: 'Accès administrateur requis.' });
  }

  const jeton = enTete.split(' ')[1];
  if (!jeton) {
    return res.status(401).json({ success: false, error: 'Accès administrateur requis.' });
  }

  try {
    const decode = jwt.verify(jeton, process.env.JWT_SECRET);
    // Le rôle est porté par le jeton lui-même : un commerçant qui aurait
    // réussi à s'inscrire avec l'adresse de l'admin n'obtient pas ce rôle,
    // car seul /api/admin/login le signe.
    if (decode.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Accès administrateur requis.' });
    }
    req.admin = decode;
    return next();
  } catch {
    return res.status(401).json({ success: false, error: 'Accès administrateur requis.' });
  }
}

module.exports = adminAuth;
