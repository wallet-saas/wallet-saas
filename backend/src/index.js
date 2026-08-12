const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Whop webhook (MUST be before express.json to receive raw body) ───────────
const whopWebhookRoutes = require('./routes/whop');
app.use('/api/webhooks', whopWebhookRoutes);

// CORS — restreindre aux origines autorisées en production
const corsOptions = {
  origin: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(s => s.trim())
    : process.env.NODE_ENV === 'production'
      ? ['https://stamply-gamma.vercel.app', 'https://stamply.vercel.app']  // défaut prod
      : '*', // en dev on autorise tout
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
  maxAge: 86400, // 24h de cache preflight
};

// Middlewares de sécurité et logging
// helmet impose par défaut « Cross-Origin-Resource-Policy: same-origin ».
// Le bouton « Ajouter à Apple Wallet » vit sur le domaine Vercel et le fichier
// .pkpass est servi depuis Render : Safari applique strictement cette règle et
// refuse le téléchargement (« Safari ne peut pas télécharger ce fichier »).
// Cette API est publique par nature — pages d'installation, QR codes, passes —
// et sa protection repose sur l'authentification, pas sur cet en-tête.
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  // La politique de contenu par défaut ne s'applique qu'à des pages HTML ;
  // ici elle gêne les pages servies au client (formulaire d'avis, installation).
  contentSecurityPolicy: false,
}));
app.use(morgan('dev'));
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
const commercantsRoutes = require('./routes/commercants');
const authRoutes = require('./routes/auth');
const walletRoutes = require('./routes/wallet');
const scanRoutes = require('./routes/scan');
const notificationsRoutes = require('./routes/notifications');
const avisRoutes = require('./routes/avis');
const geolocationRoutes = require('./routes/geolocation');
const menusRoutes = require('./routes/menus');
const offresRoutes = require('./routes/offres');
const analyticsRoutes = require('./routes/analytics');
const subscriptionRoutes = require('./routes/subscription');
const imagesRoutes = require('./routes/images');
const healthRoutes = require('./routes/health');
const badgesRoutes = require('./routes/badges');
const autoReviewRoutes = require('./routes/autoReview');

const offresFlashRoutes = require('./routes/offres-flash');
const rewardsRoutes = require('./routes/rewards');
const qrCodeRoutes = require('./routes/qrCode');
const adminRoutes = require('./routes/admin');
const analyticsV2Routes = require('./routes/analytics');
const appleWebServiceRoutes = require('./routes/appleWebService');
const relanceRoutes = require('./routes/relance');

app.use('/api/commercants', commercantsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/scan', scanRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/avis', avisRoutes);
app.use('/api/geolocation', geolocationRoutes);
app.use('/api/menus', menusRoutes);
app.use('/api/offres', offresRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/employes', require('./routes/employes'));
app.use('/api/subscription', subscriptionRoutes);
app.use('/api/images', imagesRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/badges', badgesRoutes);
app.use('/api/auto-review', autoReviewRoutes);
app.use('/api/offres-flash', offresFlashRoutes);
app.use('/api/rewards', rewardsRoutes);
app.use('/api/qr', qrCodeRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/analytics/v2', analyticsV2Routes);
app.use('/api/wallet', appleWebServiceRoutes);
app.use('/api/relance', relanceRoutes);

// Note: /health is also registered via healthRoutes above (line 54)

// Route de test
app.get('/', (req, res) => {
  res.json({
    message: 'API Stamply - Backend Supabase',
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    endpoints: {
      auth: '/api/auth',
      commercants: '/api/commercants',
      wallet: '/api/wallet',
      scan: '/api/scan',
      notifications: '/api/notifications',
      avis: '/api/avis',
      geolocation: '/api/geolocation',
      menus: '/api/menus',
      offres: '/api/offres',
      analytics: '/api/analytics',
      subscription: '/api/subscription',
      webhooks: '/api/webhooks',
      health: '/health',
    }
  });
});

// Gestion des erreurs 404
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Route non trouvée'
  });
});

// Gestion globale des erreurs
app.use((err, req, res, next) => {
  console.error('Erreur serveur:', err.stack);
  res.status(500).json({
    success: false,
    error: 'Erreur interne du serveur'
  });
});

// Filet de sécurité : une tâche de fond ne doit jamais couper le service.
//
// Depuis Node 15, une promesse rejetée sans gestionnaire arrête le processus
// (code 1). Nos envois différés — demande d'avis, notification programmée —
// sont lancés par setTimeout, hors de toute requête HTTP : personne n'est là
// pour rattraper leur erreur. Un simple incident réseau vers Supabase, une
// heure après un scan, suffisait donc à faire tomber le backend pour TOUS les
// commerçants, sur toutes les pages, sans rapport avec ce qu'ils faisaient.
process.on('unhandledRejection', (raison) => {
  console.error('[Serveur] Promesse rejetée sans gestionnaire — le service reste en ligne :', raison);
});

// Une exception non rattrapée n'est pas forcément fatale. Un incident réseau
// vers Apple ou Google (TLS, connexion coupée, délai dépassé) survient hors de
// toute requête et ne corrompt rien : arrêter le service pour tous les
// commerçants serait une réaction disproportionnée. On ne rend la main à Render
// que pour une erreur de programmation, où l'état du processus est incertain.
const ERREURS_RESEAU = new Set([
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN',
  'ERR_HTTP2_STREAM_CANCEL', 'ERR_HTTP2_GOAWAY_SESSION', 'ERR_STREAM_PREMATURE_CLOSE',
]);

process.on('uncaughtException', (err) => {
  if (ERREURS_RESEAU.has(err?.code)) {
    console.error(`[Serveur] Incident réseau (${err.code}) — le service reste en ligne :`, err.message);
    return;
  }
  console.error('[Serveur] Exception non rattrapée, arrêt volontaire :', err);
  process.exit(1);
});

// Démarrage du serveur
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Serveur Stamply démarré sur http://localhost:${PORT}`);
  console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🔗 Supabase URL: ${process.env.SUPABASE_URL}`);
});


module.exports = app;
