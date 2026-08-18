const express = require('express');
const adminAuth = require('../middleware/adminAuth');
const router = express.Router();
const { supabase } = require('../config/supabase');
const googleWalletService = require('../services/googleWalletService');
const appleWalletService = require('../services/appleWalletService');

/**
 * GET /api/health
 * Endpoint de diagnostic — vérifie tous les services
 * Public (pas de JWT requis)
 */
router.get('/', async (req, res) => {
  const start = Date.now();
  const report = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: process.env.npm_package_version || '1.0.0',
    node: process.version,
    services: {},
  };

  // 1. Supabase
  try {
    const { error } = await supabase.from('commercants').select('id').limit(1);
    report.services.supabase = error
      ? { status: 'error', error: error.message }
      : { status: 'ok' };
  } catch (err) {
    report.services.supabase = { status: 'error', error: err.message };
  }

  // 2. Google Wallet
  try {
    const walletConfigured = googleWalletService.isConfigured
      ? googleWalletService.isConfigured()
      : false;
    report.services.google_wallet = {
      status: walletConfigured ? 'ok' : 'simulation',
      configured: walletConfigured,
      mode: walletConfigured ? 'live' : 'simulation (pas de credentials)',
    };
  } catch (err) {
    report.services.google_wallet = { status: 'error', error: err.message };
  }

  // 3. FCM (Firebase)
  report.services.fcm = {
    status: process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_BASE64
      ? 'configured'
      : 'not_configured',
  };

  // 5. Apple Wallet
  try {
    const awConfigured = appleWalletService.isConfigured();
    report.services.apple_wallet = {
      status: awConfigured ? 'ok' : 'not_configured',
      configured: awConfigured,
      mode: awConfigured ? 'live' : 'pas de certificats',
    };
  } catch (err) {
    report.services.apple_wallet = { status: 'error', error: err.message };
  }

  // Global status
  const hasError = Object.values(report.services).some(
    (s) => s.status === 'error'
  );
  if (hasError) report.status = 'degraded';

  report.response_time_ms = Date.now() - start;

  res.json(report);
});

/**
 * GET /api/health/diagnostics
 * Diagnostic détaillé — pour le dashboard admin
 * Public (pas de JWT — à protéger en prod avec IP whitelist)
 */
// ─── GET /api/health/urls ─────────────────────────────────────────────────────
// Diagnostic rapide : quelle adresse est réellement utilisée pour construire
// les liens d'installation et les QR codes. Aucun secret exposé.

router.get('/urls', adminAuth, (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL || '(non défini — repli sur localhost)';
  const apiUrl = process.env.API_URL || '(non défini)';

  res.json({
    success: true,
    frontend_url: frontendUrl,
    api_url: apiUrl,
    exemple_lien_installation: `${frontendUrl}/install/<id-du-commercant>`,
    remarque: "Le QR d'installation encode exactement cette adresse. Si elle ne correspond pas à votre site en ligne, corrigez FRONTEND_URL sur Render.",
  });
});

router.get('/diagnostics', adminAuth, async (req, res) => {
  const diagnostics = {
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    env_vars: {
      supabase_url: process.env.SUPABASE_URL ? '✅ configuré' : '❌ manquant',
      supabase_service_key: process.env.SUPABASE_SERVICE_ROLE_KEY ? '✅ configuré' : '❌ manquant',
      jwt_secret: process.env.JWT_SECRET ? '✅ configuré' : '❌ manquant',
      whop_api_key: process.env.WHOP_API_KEY?.startsWith('apik') ? '✅ configuré' : '❌ manquant',
      whop_webhook: process.env.WHOP_WEBHOOK_SECRET ? '✅ configuré' : '❌ manquant',
      whop_product_id: process.env.WHOP_PRODUCT_ID ? '✅ configuré' : '❌ manquant',
      google_wallet_issuer: process.env.GOOGLE_WALLET_ISSUER_ID ? '✅ configuré' : '❌ manquant',
      google_wallet_key: process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY || process.env.GOOGLE_WALLET_KEY_JSON || process.env.GOOGLE_WALLET_KEY_JSON_BASE64 || process.env.GOOGLE_WALLET_KEY_FILE
        ? '✅ configuré'
        : '❌ manquant',
      fcm_key: process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || process.env.FIREBASE_SERVICE_ACCOUNT_PATH
        ? '✅ configuré'
        : '❌ manquant',
      apple_pass_type: process.env.APPLE_PASS_TYPE_ID ? '✅ configuré' : '❌ manquant',
      apple_team: process.env.APPLE_TEAM_ID ? '✅ configuré' : '❌ manquant',
      apple_cert: process.env.APPLE_SIGNER_CERT_BASE64 ? '✅ configuré' : '❌ manquant',
      apple_key: process.env.APPLE_SIGNER_KEY_BASE64 ? '✅ configuré' : '❌ manquant',
      apple_wwdr: process.env.APPLE_WWDR_BASE64 ? '✅ configuré' : '❌ manquant',
      cors_origin: process.env.CORS_ORIGIN || 'non défini (accepte tout)',
    },
    memory: {
      used_mb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      total_mb: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
    },
  };

  res.json(diagnostics);
});

/**
 * GET /api/health/test-apple
 * Teste la génération d'un pass Apple Wallet et retourne l'erreur exacte
 */
router.get('/test-apple', adminAuth, async (req, res) => {
  const result = {
    configured: appleWalletService.isConfigured(),
    pass_type_id: appleWalletService.APPLE_PASS_TYPE_ID || 'N/A',
    generate_test: null,
    error: null,
  };

  // Test generateSaveUrl avec un commerçant factice
  try {
    const testCarte = { pass_serial_number: 'test-00000000-0000-0000-0000-000000000000', points: 0 };
    const testCommercant = {
      nom_enseigne: 'Test',
      carte_couleur_primaire: '#6366f1',
      carte_couleur_secondaire: '#a5b4fc',
      points_recompense: 10,
      adresse: '1 rue Test',
      ville: 'Paris',
    };
    const url = await appleWalletService.generateSaveUrl(testCarte, testCommercant);
    result.generate_test = url ? '✅ URL générée: ' + url : '❌ null';
  } catch (err) {
    result.generate_test = '❌ Erreur';
    result.error = err.message;
  }

  res.json(result);
});

module.exports = router;
