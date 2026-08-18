/**
 * Stamply — Routes Analytics Admin
 * 
 * API endpoints pour le dashboard analytics avancé :
 * - GET /api/analytics/dashboard → Toutes les métriques
 * - GET /api/analytics/mrr
 * - GET /api/analytics/churn
 * - GET /api/analytics/ltv
 * - GET /api/analytics/arpu
 * - GET /api/analytics/signups
 * - GET /api/analytics/revenue
 * - GET /api/analytics/retention
 * - GET /api/analytics/scans
 * - GET /api/analytics/top-commerçants
 * - GET /api/analytics/projections
 */

const express = require('express');
const router = express.Router();
const analyticsService = require('../services/analyticsService');
const authMiddleware = require('../middleware/authMiddleware');
const adminAuth = require('../middleware/adminAuth');
const commercantAnalyticsService = require('../services/commercantAnalyticsService');

// ⚠️ Les routes ci-dessous exposent la santé financière de Stamply :
// chiffre d'affaires, MRR, taux de résiliation, classement des commerçants.
// Elles étaient accessibles sans aucune authentification. Elles sont
// désormais réservées à la console d'administration.

// ─── GET /api/analytics/dashboard ─────────────────────────────────────────────

router.get('/dashboard', adminAuth, async (req, res) => {
  try {
    const dashboard = await analyticsService.getAnalyticsDashboard();
    res.json({ success: true, data: dashboard });
  } catch (err) {
    console.error('[Analytics] Dashboard error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/mrr ───────────────────────────────────────────────────

router.get('/mrr', adminAuth, async (req, res) => {
  try {
    const mrr = await analyticsService.getMRR();
    res.json({ success: true, data: mrr });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/churn ─────────────────────────────────────────────────

router.get('/churn', adminAuth, async (req, res) => {
  try {
    const churn = await analyticsService.getChurnRate();
    res.json({ success: true, data: churn });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/ltv ───────────────────────────────────────────────────

router.get('/ltv', adminAuth, async (req, res) => {
  try {
    const ltv = await analyticsService.getLTV();
    res.json({ success: true, data: ltv });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/arpu ──────────────────────────────────────────────────

router.get('/arpu', adminAuth, async (req, res) => {
  try {
    const arpu = await analyticsService.getARPU();
    res.json({ success: true, data: arpu });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/signups ───────────────────────────────────────────────

router.get('/signups', adminAuth, async (req, res) => {
  try {
    const signups = await analyticsService.getSignupHistory();
    res.json({ success: true, data: signups });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/revenue ───────────────────────────────────────────────

router.get('/revenue', adminAuth, async (req, res) => {
  try {
    const revenue = await analyticsService.getRevenueHistory();
    res.json({ success: true, data: revenue });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/retention ─────────────────────────────────────────────

router.get('/retention', adminAuth, async (req, res) => {
  try {
    const retention = await analyticsService.getRetention();
    res.json({ success: true, data: retention });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/scans ─────────────────────────────────────────────────

router.get('/scans', adminAuth, async (req, res) => {
  try {
    const scans = await analyticsService.getScanStats();
    res.json({ success: true, data: scans });
  } catch (err) {
    res.status(500). json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/top-commerçants ───────────────────────────────────────

// Le chemin d'origine contient une cédille : les navigateurs l'encodent en
// %C3%A7 et Express ne reconnaissait plus la route — elle répondait 404 depuis
// le début. On garde les deux écritures, la version sans accent fonctionne.
router.get(['/top-commercants', '/top-commerçants'], adminAuth, async (req, res) => {
  try {
    const top = await analyticsService.getTopCommerçants();
    res.json({ success: true, data: top });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/projections ───────────────────────────────────────────

router.get('/projections', adminAuth, async (req, res) => {
  try {
    const projections = await analyticsService.getProjections();
    res.json({ success: true, data: projections });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/analytics/commercant ────────────────────────────────────────────
// Dashboard analytics pour le commerçant connecté

// ─── Tableau de bord du commerçant ────────────────────────────────────────────
// Ces routes alimentent la page d'accueil et le module Analytics. Leurs
// handlers existaient dans analyticsController mais n'étaient montés nulle
// part : le frontend recevait donc un 404 sur chacune d'elles.

const analyticsController = require('../controllers/analyticsController');

router.get('/overview', authMiddleware, analyticsController.overview);
router.get('/cards', authMiddleware, analyticsController.cardsEvolution);
router.get('/notifications', authMiddleware, analyticsController.notificationsStats);
router.get('/clients-dormants', authMiddleware, analyticsController.clientsDormants);
router.get('/avis', authMiddleware, analyticsController.avisStats);
router.get('/offres', authMiddleware, analyticsController.offresStats);

router.get('/commercant', authMiddleware, async (req, res) => {
  try {
    const commercantId = req.commercant.id;
    const dashboard = await commercantAnalyticsService.getDashboard(commercantId);
    res.json({ success: true, data: dashboard });
  } catch (err) {
    console.error('[Analytics] Dashboard commerçant error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
