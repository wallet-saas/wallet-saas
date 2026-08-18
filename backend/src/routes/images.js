const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');
const authMiddleware = require('../middleware/authMiddleware');
const multer = require('multer');

// ─── Multer config (mémoire, pas de disque) ────────────────────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Format non supporté (JPG, PNG, WebP uniquement)'));
    }
  },
});

const BUCKET = 'card-assets';
const TAILLE_MAX = 5 * 1024 * 1024;

/**
 * Identifie le format d'une image par sa signature binaire, pas par son nom
 * ni par ce que le navigateur annonce. Renvoie null si ce n'est pas une image
 * que nous acceptons.
 */
function formatReel(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF'
      && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

/**
 * POST /api/images/upload
 * Upload un fichier (image de fond ou logo) vers Supabase Storage.
 * Utilise la service role key du backend (contourne RLS).
 * Protégé par JWT.
 * 
 * multipart/form-data:
 *   - file: le fichier image
 *   - type: 'background' | 'logo'
 */
router.post('/upload', authMiddleware, upload.single('file'), async (req, res) => {
  try {
    const { id: commercantId } = req.commercant;
    const type = req.body.type || 'background';
    
    let fileBuffer;
    let fileMimeType;
    
    if (req.file) {
      // Le filtre de multer se fie au type annoncé par le navigateur. On
      // revérifie sur le contenu : un fichier peut s'annoncer image/png et
      // contenir tout autre chose, et ce dépôt est public en lecture.
      fileBuffer = req.file.buffer;
      fileMimeType = formatReel(fileBuffer);
      if (!fileMimeType) {
        return res.status(400).json({ success: false, error: 'Format non supporté (JPG, PNG ou WebP).' });
      }
    } else if (req.body.image) {
      // Envoi en base64 depuis le tableau de bord.
      //
      // Ce chemin contournait tout : ni la limite de 5 Mo, ni le contrôle du
      // format appliqués à l'envoi classique. Le type était déduit du nom de
      // fichier fourni par le navigateur — donc de ce que l'expéditeur voulait
      // bien déclarer. On applique ici les mêmes règles, et on décide du format
      // en lisant les premiers octets du fichier plutôt qu'en croyant son nom.
      const base64Data = req.body.image.replace(/^data:image\/\w+;base64,/, '');
      fileBuffer = Buffer.from(base64Data, 'base64');

      if (fileBuffer.length > TAILLE_MAX) {
        return res.status(413).json({ success: false, error: 'Image trop lourde (5 Mo maximum).' });
      }

      fileMimeType = formatReel(fileBuffer);
      if (!fileMimeType) {
        return res.status(400).json({ success: false, error: 'Format non supporté (JPG, PNG ou WebP).' });
      }
    } else {
      return res.status(400).json({ success: false, error: 'Aucun fichier fourni.' });
    }

    if (!['background', 'logo'].includes(type)) {
      return res.status(400).json({ success: false, error: 'Type invalide (background ou logo).' });
    }

    // Nom fichier unique
    const ext = fileMimeType.split('/')[1] || 'jpg';
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 8);
    const fileName = `merchant_${commercantId}/${type}_${timestamp}_${random}.${ext}`;

    // Upload via Supabase Storage (service role = bypass RLS)
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .upload(fileName, fileBuffer, {
        cacheControl: '3600',
        upsert: false,
        contentType: fileMimeType,
      });

    if (error) {
      console.error('[images] Erreur Supabase Storage:', error);
      return res.status(500).json({ success: false, error: `Erreur upload: ${error.message}` });
    }

    // Récupérer l'URL publique
    const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(data.path);

    // Sauvegarder l'URL dans le commercant selon le type
    const updateField = type === 'logo' ? 'carte_logo_url' : 'carte_background_image_url';
    const { error: updateError } = await supabase
      .from('commercants')
      .update({ [updateField]: urlData.publicUrl })
      .eq('id', commercantId);

    if (updateError) {
      console.error('[images] Erreur update commercant:', updateError);
    }

    res.json({
      success: true,
      data: {
        url: urlData.publicUrl,
        type,
      },
    });
  } catch (err) {
    console.error('[images] Erreur upload:', err);
    res.status(500).json({ success: false, error: err.message || 'Erreur lors de l\'upload.' });
  }
});

/**
 * GET /api/images/:commercantId
 * Sert le logo d'un commerçant.
 * Public — pas de JWT requis
 */
router.get('/:commercantId', async (req, res) => {
  try {
    const { commercantId } = req.params;

    const { data: commercant, error } = await supabase
      .from('commercants')
      .select('carte_logo_url, template_metier')
      .eq('id', commercantId)
      .single();

    if (error || !commercant) {
      return res.status(404).json({ success: false, error: 'Commerçant introuvable.' });
    }

    const selfUrl = req.protocol + '://' + req.get('host');
    const logo = commercant.carte_logo_url || '';
    
    const templateLogos = {
      boulangerie: 'https://placehold.co/200x200/D97706/ffffff?text=B',
      coiffeur: 'https://placehold.co/200x200/7C3AED/ffffff?text=C',
      restaurant: 'https://placehold.co/200x200/DC2626/ffffff?text=R',
      kine: 'https://placehold.co/200x200/059669/ffffff?text=K',
      garagiste: 'https://placehold.co/200x200/374151/ffffff?text=G',
    };

    const isSelfUrl = logo && (
      logo.startsWith(selfUrl)
      || logo.startsWith('/api/')
      || logo.includes('stamply-backend')
      || logo.includes('render.com')
      || logo.includes('localhost')
      || logo.includes('127.0.0.1')
      || logo.includes('/api/images/')
      || logo.includes('/wallet/')
    );

    if (logo.startsWith('http') && !isSelfUrl) {
      return res.redirect(302, logo);
    }

    const logoUrl = isSelfUrl
      ? (templateLogos[commercant.template_metier] || 'https://placehold.co/200x200/6366f1/ffffff?text=S')
      : (commercant.carte_logo_url || templateLogos[commercant.template_metier] || 'https://placehold.co/200x200/6366f1/ffffff?text=S');

    res.json({
      success: true,
      data: { logo_url: logoUrl, template_metier: commercant.template_metier },
    });
  } catch (err) {
    console.error('[images] Erreur:', err);
    res.status(500).json({ success: false, error: 'Erreur lors de la récupération du logo.' });
  }
});

// ─── GET /api/images — Lister les images du commerçant ───────────────────────
router.get('/', authMiddleware, async (req, res) => {
  try {
    const { id: commercantId } = req.commercant;
    const folderPath = `merchant_${commercantId}`;

    const { data, error } = await supabase.storage
      .from('card-assets')
      .list(folderPath, { limit: 50, offset: 0, sortBy: { column: 'created_at', order: 'desc' } });

    if (error) throw error;

    const images = (data || []).map(f => ({
      name: f.name,
      size: f.metadata?.size || 0,
      created_at: f.created_at,
    }));

    res.json({ success: true, data: images });
  } catch (err) {
    console.error('[images] Erreur liste:', err);
    res.status(500).json({ success: false, error: 'Erreur lors de la récupération des images.' });
  }
});

module.exports = router;
