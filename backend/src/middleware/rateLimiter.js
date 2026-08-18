/**
 * Rate limiting en mémoire pour les endpoints sensibles
 * Protège contre les attaques brute-force
 */

// Map<IP, { count, resetTime }>
const rateLimitMap = new Map();

/**
 * Crée un middleware de rate limiting
 * @param {number} maxRequests - Nombre max de requêtes par fenêtre
 * @param {number} windowMs - Durée de la fenêtre en ms
 * @param {string} message - Message d'erreur
 */
function createRateLimiter(maxRequests = 10, windowMs = 60 * 1000, message = 'Trop de requêtes. Réessayez plus tard.') {
  return (req, res, next) => {
    const ip = req.ip || req.connection?.remoteAddress || 'unknown';
    const now = Date.now();

    const entry = rateLimitMap.get(ip);

    if (!entry || now > entry.resetTime) {
      // Nouvelle fenêtre ou fenêtre expirée
      rateLimitMap.set(ip, {
        count: 1,
        resetTime: now + windowMs,
      });
      return next();
    }

    if (entry.count >= maxRequests) {
      const retryAfterMs = entry.resetTime - now;
      return res.status(429).json({
        success: false,
        error: message,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      });
    }

    entry.count++;
    next();
  };
}

// Rate limiter pour le login (5 tentatives par minute)
const loginRateLimiter = createRateLimiter(5, 60 * 1000, 'Trop de tentatives de connexion. Réessayez dans 1 minute.');

// Rate limiter pour le register (3 inscriptions par 10 minutes)
const registerRateLimiter = createRateLimiter(3, 10 * 60 * 1000, 'Trop d\'inscriptions. Réessayez dans 10 minutes.');

// Rate limiter pour le scan (30 scans par minute par IP)
const scanRateLimiter = createRateLimiter(30, 60 * 1000, 'Trop de scans. Réessayez dans quelques secondes.');

// Rate limiter pour les notifications (5 envois par minute)
const notificationRateLimiter = createRateLimiter(5, 60 * 1000, 'Trop de notifications. Réessayez dans 1 minute.');

// Filet général posé sur toute l'API : 300 requêtes par minute et par adresse.
// Un commerçant en plein rush reste très en dessous ; un script qui martèle
// une route se fait couper, y compris sur les routes ajoutées plus tard.
const plafondGeneral = createRateLimiter(
  300, 60 * 1000,
  'Trop de requêtes. Patientez quelques secondes.'
);

// Création d'une carte client : c'est la route la plus coûteuse du service
// (signature Apple, appel Google). 10 par minute et par adresse suffisent
// largement à une file d'attente au comptoir.
const creationCarteRateLimiter = createRateLimiter(
  10, 60 * 1000,
  'Trop de demandes de carte. Réessayez dans une minute.'
);

// Formulaires ouverts aux clients (avis, informations personnelles) : sans
// limite, on peut les remplir en boucle et polluer les statistiques.
const formulairePublicRateLimiter = createRateLimiter(
  20, 60 * 1000,
  'Trop de tentatives. Réessayez dans une minute.'
);

// Nettoyage périodique des entrées expirées (toutes les 5 minutes)
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateLimitMap.entries()) {
    if (now > entry.resetTime) {
      rateLimitMap.delete(ip);
    }
  }
}, 5 * 60 * 1000);

module.exports = {
  loginRateLimiter,
  registerRateLimiter,
  scanRateLimiter,
  notificationRateLimiter,
  plafondGeneral,
  creationCarteRateLimiter,
  formulairePublicRateLimiter,
  createRateLimiter,
};
