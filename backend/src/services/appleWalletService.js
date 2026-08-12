/**
 * Service Apple Wallet — Stamply
 * 
 * Génération de cartes .pkpass pour Apple Wallet.
 * Utilise les certificats Apple Developer.
 * 
 * Les certificats peuvent venir de :
 *   1. Variables d'environnement APPLE_*_BASE64 (prioritaire — pour Render)
 *   2. Fichiers dans APPLE_CERT_PATH (pour le développement local)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const carteTypeService = require('./carteTypeService');
const archiver = require('archiver');
const forge = require('node-forge');
const { supabase } = require('../config/supabase');

const APPLE_TEAM_ID = process.env.APPLE_TEAM_ID || '4YVDLJ57J7';
const APPLE_PASS_TYPE_ID = process.env.APPLE_PASS_TYPE_ID || 'pass.com.stamply.4YVDLJ57J7';
const APPLE_CERT_PATH = process.env.APPLE_CERT_PATH || './config/apple-certs';
const FRONTEND_URL = process.env.FRONTEND_URL
  || (process.env.NODE_ENV === 'production' ? 'https://stamply-gamma.vercel.app' : 'http://localhost:3001');
const API_URL = process.env.API_URL
  || (process.env.NODE_ENV === 'production' ? 'https://stamply-backend-gn8z.onrender.com' : 'http://localhost:3000');

const APNS_KEY_PATH = process.env.APNS_KEY_PATH || path.join(process.cwd(), APPLE_CERT_PATH, 'apns.pem');
const APNS_TEAM_ID = process.env.APPLE_TEAM_ID || '4YVDLJ57J7';
const APNS_KEY_ID = process.env.APNS_KEY_ID || null;
const APNS_TOPIC = process.env.APPLE_PASS_TYPE_ID || 'pass.com.stamply.4YVDLJ57J7';

// Le dossier du gabarit est résolu à partir de l'emplacement de CE fichier,
// pas du répertoire de travail : selon la façon dont le serveur est lancé
// (depuis la racine du dépôt ou depuis backend/), process.cwd() change et le
// gabarit devient introuvable. Le pass part alors SANS icon.png ni logo.png,
// et Safari refuse un pass dépourvu d'icône avec « ne peut pas télécharger ».
const CHEMINS_GABARIT = [
  path.join(__dirname, '..', '..', 'config', 'apple-certs', 'StamplyLoyalty.pass'),
  path.join(process.cwd(), APPLE_CERT_PATH, 'StamplyLoyalty.pass'),
  path.join(process.cwd(), 'backend', 'config', 'apple-certs', 'StamplyLoyalty.pass'),
];
const TEMPLATE_DIR = CHEMINS_GABARIT.find(c => {
  try { return fs.existsSync(path.join(c, 'pass.json')); } catch { return false; }
}) || CHEMINS_GABARIT[0];

console.log(`[AppleWallet] Gabarit du pass : ${TEMPLATE_DIR}`);
for (const image of ['icon.png', 'icon@2x.png', 'logo.png', 'logo@2x.png']) {
  if (!fs.existsSync(path.join(TEMPLATE_DIR, image))) {
    console.error(`[AppleWallet] ⚠️  ${image} INTROUVABLE — iOS refusera le pass (« Safari ne peut pas télécharger ce fichier »).`);
  }
}
const CERTS_DIR = path.join(process.cwd(), APPLE_CERT_PATH);

/**
 * Charge un certificat depuis une variable d'env base64 ou depuis un fichier.
 */
function loadCert(envKey, fileName) {
  // 1. Essayer variable d'environnement base64
  const envValue = process.env[envKey];
  if (envValue) {
    try {
      return Buffer.from(envValue, 'base64').toString('utf-8');
    } catch {
      console.warn(`[AppleWallet] Erreur décodage ${envKey}, fallback fichier`);
    }
  }

  // 2. Essayer le fichier
  const filePath = path.join(CERTS_DIR, fileName);
  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf-8');
  }

  return null;
}

/**
 * Vérifie si Apple Wallet est configuré.
 */
function isConfigured() {
  if (!APPLE_TEAM_ID) return false;

  const signerCert = loadCert('APPLE_SIGNER_CERT_BASE64', 'signerCert.pem');
  const signerKey = loadCert('APPLE_SIGNER_KEY_BASE64', 'signerKey.pem');
  const wwdr = loadCert('APPLE_WWDR_BASE64', 'wwdr.pem');

  return !!(signerCert && signerKey && wwdr);
}

/**
 * Lit et parse le template pass.json.
 */
function getPassTemplate() {
  const templatePath = path.join(TEMPLATE_DIR, 'pass.json');
  if (!fs.existsSync(templatePath)) return null;
  return JSON.parse(fs.readFileSync(templatePath, 'utf-8'));
}

/**
 * Calcule le SHA1 d'un fichier.
 */
function sha1(filePath) {
  return crypto.createHash('sha1').update(fs.readFileSync(filePath)).digest('hex');
}

/**
 * Génère un fichier .pkpass Apple Wallet.
 * 
 * @param {Object} carte       - { pass_serial_number, points }
 * @param {Object} commercant  - { id, nom_enseigne, carte_couleur_primaire, carte_couleur_secondaire, points_recompense, adresse, ville }
 * @returns {string|null}      - URL de téléchargement du .pkpass ou null
 */
async function generateSaveUrl(carte, commercant) {
  if (!isConfigured()) {
    console.log('[AppleWallet] generateSaveUrl: isConfigured() false');
    return null;
  }

  const serialNumber = carte.pass_serial_number;
  console.log(`[AppleWallet] generateSaveUrl: URL dynamique pour ${serialNumber}`);
  // Retourne l'URL de téléchargement — le pkpass est généré à la volée
  // pour contourner le système de fichiers éphémère de Render
  return `${API_URL}/api/wallet/pkpass/${serialNumber}.pkpass`;
}

/**
 * Sert un fichier .pkpass au client — généré à la volée
 * (contourne le système de fichiers éphémère de Render).
 */
async function servePkpass(req, res) {
  const fileName = req.params.fileName;
  if (!fileName || !fileName.endsWith('.pkpass')) {
    return res.status(404).json({ error: 'Fichier introuvable' });
  }

  const serialNumber = fileName.replace(/\.pkpass$/, '');

  try {
    const { data: carte, error: carteErr } = await supabase
      .from('cartes')
      .select('*')  // tolérant : une colonne absente ne doit pas empêcher la carte de se générer
      .eq('pass_serial_number', serialNumber)
      .single();

    if (carteErr || !carte) {
      console.error(`[AppleWallet] servePkpass 404 carte ${serialNumber}:`, carteErr?.message || 'introuvable');
      return res.status(404).json({ error: 'Carte introuvable' });
    }

    const { data: commercant, error: commErr } = await supabase
      .from('commercants')
      .select('*')  // idem : le pass se génère avec ce qui est disponible
      .eq('id', carte.commercant_id)
      .single();

    if (commErr || !commercant) {
      return res.status(404).json({ error: 'Commerce introuvable' });
    }

    console.log(`[AppleWallet] servePkpass: génération du pass ${serialNumber}`);
    const pkpassBuffer = await generatePkpassBuffer(carte, commercant);
    if (!pkpassBuffer) {
      return res.status(500).json({ error: 'Erreur génération du pass' });
    }

    // Pas de Content-Disposition : Safari iOS route le fichier vers Wallet
    // via le Content-Type seul. 'attachment' ET 'inline' cassent tous deux
    // le flux d'ajout sur certains iOS (constaté en réel).
    res.setHeader('Content-Type', 'application/vnd.apple.pkpass');
    // Le pass est téléchargé depuis un autre domaine que celui de la page :
    // sans cet en-tête, Safari bloque la ressource.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    // Un pkpass est déjà une archive compressée. Si un intermédiaire (le proxy
    // de Render) la recompresse, le Content-Length annoncé ne correspond plus
    // au corps réel et Safari interrompt le téléchargement. On interdit donc
    // toute transformation, et on laisse Express calculer la longueur.
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Content-Transfer-Encoding', 'binary');
    return res.end(pkpassBuffer);
  } catch (error) {
    console.error('[AppleWallet] servePkpass error:', error.message);
    return res.status(500).json({ error: 'Erreur serveur' });
  }
}

/**
 * Envoie une notification push APNS pour signaler à l'iPhone
 * qu'il doit récupérer le pass mis à jour (qui contient le message).
 * 
 * Contrairement à updatePoints(), cette fonction ne met pas à jour les points —
 * elle envoie juste le signal "content-available" pour que l'iPhone
 * appelle le web service et récupère le pass avec le message de notification.
 * 
 * Le changeMessage "🎯 {{NOTIF_BODY}}" dans pass.json fera apparaître
 * une notification système sur l'iPhone.
 * 
 * @param {string} serialNumber - pass_serial_number de la carte
 */
async function notifyPush(serialNumber) {
  if (!isConfigured()) return;

  try {
    const { data: carte } = await supabase
      .from('cartes')
      .select('apple_push_token')
      .eq('pass_serial_number', serialNumber)
      .single();

    if (!carte || !carte.apple_push_token) {
      console.log(`[AppleWallet] Pas de push token pour ${serialNumber}`);
      return;
    }

    // Utiliser le même certificat que pour signer les passes
    // (Apple permet d'utiliser le cert Pass Type ID pour les push)
    const signerCert = loadCert('APPLE_SIGNER_CERT_BASE64', 'signerCert.pem');
    const signerKey = loadCert('APPLE_SIGNER_KEY_BASE64', 'signerKey.pem');
    if (!signerCert || !signerKey) {
      console.log(`[AppleWallet] ⚠️ Certificat signataire manquant — push non envoyé pour ${serialNumber}`);
      return;
    }

    const http2 = require('http2');

    // Ne JAMAIS passer l'option "ca" ici. Elle ne s'ajoute pas aux autorités de
    // confiance de Node : elle les REMPLACE. Le serveur d'Apple présente un
    // certificat signé par une autorité publique, pas par le WWDR — en forçant
    // le WWDR, Node ne trouvait plus l'émetteur et la connexion échouait
    // ("unable to get local issuer certificate"). Le WWDR sert à signer les
    // passes, pas à valider le serveur APNS.
    const client = http2.connect('https://api.push.apple.com:443', {
      key: signerKey,
      cert: signerCert,
    });

    // Une session http2 sans écouteur d'erreur fait remonter l'incident en
    // exception non rattrapée, qui arrête le processus. L'écouteur sur la
    // requête ne suffit pas : la panne TLS est émise par la session, pas par
    // la requête. C'est ce qui coupait le backend à chaque push en échec.
    client.on('error', (err) => {
      console.error('[AppleWallet] ❌ Connexion APNS impossible:', err.message);
    });

    const payload = JSON.stringify({
      aps: {
        'content-available': 1,
      },
    });

    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${carte.apple_push_token}`,
      'apns-topic': APNS_TOPIC,
      'apns-push-type': 'alert', // Apple DTS : pass update = payload JSON vide, type alert (background = throttling iOS)
      'apns-priority': '10',
    });

    req.on('response', (headers) => {
      const status = headers[':status'];
      if (status === 200) {
        console.log(`[AppleWallet] ✅ Push APNS envoyé pour ${serialNumber}`);
      } else {
        console.error(`[AppleWallet] ❌ Push APNS refusé (status ${status})`);
      }
      client.close();
    });

    req.on('error', (err) => {
      console.error('[AppleWallet] ❌ Erreur push APNS:', err.message);
      client.close();
    });

    req.end(payload);
  } catch (error) {
    console.error('[AppleWallet] notifyPush error:', error.message);
  }
}

/**
 * Envoie une notification push APNS pour mettre à jour une carte Apple Wallet.
 * 
 * @param {string} serialNumber - pass_serial_number de la carte
 * @param {number} newPoints    - nouveau solde de points
 */
async function updatePoints(serialNumber, newPoints) {
  if (!isConfigured()) return;

  try {
    // Récupérer le push token stocké
    const { data: carte } = await supabase
      .from('cartes')
      .select('apple_push_token, apple_device_id')
      .eq('pass_serial_number', serialNumber)
      .single();

    if (!carte || !carte.apple_push_token) {
      console.log(`[AppleWallet] Pas de push token pour ${serialNumber} — notification ignorée`);
      return;
    }

    // Utiliser le même certificat que pour signer les passes
    // (Apple permet d'utiliser le cert Pass Type ID pour les push)
    const signerCert = loadCert('APPLE_SIGNER_CERT_BASE64', 'signerCert.pem');
    const signerKey = loadCert('APPLE_SIGNER_KEY_BASE64', 'signerKey.pem');
    if (!signerCert || !signerKey) {
      console.log(`[AppleWallet] ⚠️ Certificat signataire manquant — push non envoyé pour ${serialNumber}`);
      return;
    }

    const http2 = require('http2');

    // Ne JAMAIS passer l'option "ca" ici. Elle ne s'ajoute pas aux autorités de
    // confiance de Node : elle les REMPLACE. Le serveur d'Apple présente un
    // certificat signé par une autorité publique, pas par le WWDR — en forçant
    // le WWDR, Node ne trouvait plus l'émetteur et la connexion échouait
    // ("unable to get local issuer certificate"). Le WWDR sert à signer les
    // passes, pas à valider le serveur APNS.
    const client = http2.connect('https://api.push.apple.com:443', {
      key: signerKey,
      cert: signerCert,
    });

    // Une session http2 sans écouteur d'erreur fait remonter l'incident en
    // exception non rattrapée, qui arrête le processus. L'écouteur sur la
    // requête ne suffit pas : la panne TLS est émise par la session, pas par
    // la requête. C'est ce qui coupait le backend à chaque push en échec.
    client.on('error', (err) => {
      console.error('[AppleWallet] ❌ Connexion APNS impossible:', err.message);
    });

    const payload = JSON.stringify({
      aps: {
        'content-available': 1,
      },
    });

    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${carte.apple_push_token}`,
      'apns-topic': APNS_TOPIC,
      'apns-push-type': 'alert', // Apple DTS : pass update = payload JSON vide, type alert (background = throttling iOS)
      'apns-priority': '10',
    });

    req.on('response', (headers) => {
      const status = headers[':status'];
      if (status === 200) {
        console.log(`[AppleWallet] ✅ Push APNS envoyé pour ${serialNumber}`);
      } else {
        console.error(`[AppleWallet] ❌ Push APNS refusé (status ${status})`);
      }
      client.close();
    });

    req.on('error', (err) => {
      console.error('[AppleWallet] ❌ Erreur push APNS:', err.message);
      client.close();
    });

    req.end(payload);
  } catch (error) {
    console.error('[AppleWallet] updatePoints error:', error.message);
  }
}

/**
 * Génère un buffer .pkpass (utilisé par le web service Apple)
 * 
 * @param {Object} carte       - { pass_serial_number, points, visites }
 * @param {Object} commercant  - { nom_enseigne, carte_couleur_primaire, ... }
 * @returns {Buffer|null}
 */

// ─── Images personnalisées du commerçant ──────────────────────────────────────
// Le pass Apple embarque ses images : le logo du commerçant doit être
// téléchargé et converti en PNG aux dimensions attendues par Apple, dans les
// trois résolutions. Sans ça, toutes les cartes affichent le logo générique.

const CACHE_IMAGES = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

async function telechargerImage(url) {
  if (!url || !/^https?:\/\//.test(url)) return null;

  const enCache = CACHE_IMAGES.get(url);
  if (enCache && Date.now() - enCache.at < CACHE_TTL_MS) return enCache.buffer;

  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!reponse.ok) return null;
    const buffer = Buffer.from(await reponse.arrayBuffer());
    CACHE_IMAGES.set(url, { buffer, at: Date.now() });
    return buffer;
  } catch (err) {
    console.error(`[AppleWallet] Image inaccessible (${url}):`, err.message);
    return null;
  }
}

/**
 * Écrit les images du commerçant dans le dossier du pass.
 * Toute erreur est absorbée : on garde alors les images du template.
 */
async function preparerImagesCommercant(tmpDir, commercant, champs, couleurs) {
  if (!commercant) return;

  let sharp;
  try {
    sharp = require('sharp');
  } catch (err) {
    // Sans sharp on garde les images du gabarit — mais en silence, le commerçant
    // croit que son logo n'est pas pris en compte alors que c'est l'hébergeur.
    console.error('[AppleWallet] sharp indisponible — images du gabarit conservées :', err.message);
    return;
  }

  // Logo et photo sont récupérés en parallèle : le pass ne doit jamais attendre
  // deux téléchargements l'un après l'autre.
  const [logoBuffer, photoBuffer] = await Promise.all([
    telechargerImage(commercant.carte_logo_url),
    telechargerImage(commercant.carte_background_image_url),
  ]);

  if (logoBuffer) {
    try {
      // Les trois résolutions doivent être écrites ensemble. iOS choisit celle
      // qui correspond à l'écran : sur tout iPhone récent (Pro, Plus, Max) c'est
      // @3x. Ne remplacer que logo.png et logo@2x.png laisse le logo@3x du
      // gabarit dans le zip — et le commerçant voit le logo générique Stamply
      // sur son iPhone alors que son logo a bien été téléchargé et converti.
      await sharp(logoBuffer).resize(160, 50, { fit: 'inside', withoutEnlargement: false })
        .png().toFile(path.join(tmpDir, 'logo.png'));
      await sharp(logoBuffer).resize(320, 100, { fit: 'inside', withoutEnlargement: false })
        .png().toFile(path.join(tmpDir, 'logo@2x.png'));
      await sharp(logoBuffer).resize(480, 150, { fit: 'inside', withoutEnlargement: false })
        .png().toFile(path.join(tmpDir, 'logo@3x.png'));
      // L'icône (notifications, écran verrouillé) reprend le logo
      await sharp(logoBuffer).resize(29, 29, { fit: 'cover' })
        .png().toFile(path.join(tmpDir, 'icon.png'));
      await sharp(logoBuffer).resize(58, 58, { fit: 'cover' })
        .png().toFile(path.join(tmpDir, 'icon@2x.png'));
      await sharp(logoBuffer).resize(87, 87, { fit: 'cover' })
        .png().toFile(path.join(tmpDir, 'icon@3x.png'));
    } catch (err) {
      console.error('[AppleWallet] Conversion du logo échouée:', err.message);
    }
  } else if (commercant.carte_logo_url) {
    // Le logo est configuré mais n'a pas pu être récupéré : sans cette trace,
    // le symptôme (« mon logo n'apparaît pas ») n'a aucune explication.
    console.error(`[AppleWallet] Logo configuré mais inaccessible : ${commercant.carte_logo_url}`);
  }

  // Le bandeau illustré : la photo du commerce, avec les pastilles de tampons
  // incrustées dessus quand le programme en utilise.
  try {
    const bandeau = await ecrireBandeau({
      sharp,
      dossier: tmpDir,
      photoBuffer,
      couleurFond: couleurs.fond,
      couleurTexte: couleurs.texte,
      tampons: champs.tampons,
    });
    return { logo: !!logoBuffer, bandeau };
  } catch (err) {
    console.error('[AppleWallet] Bandeau non généré:', err.message);
    return { logo: !!logoBuffer, bandeau: false };
  }
}

// La conversion des couleurs vit dans couleurCarteService : le tableau de bord,
// Apple et Google doivent appliquer exactement la même règle.
const { versRgbApple, couleurTexteLisible, couleurFondCarte } = require('./couleurCarteService');
const { ecrireBandeau } = require('./bandeauCarteService');

async function generatePkpassBuffer(carte, commercant) {
  if (!isConfigured()) return null;

  const serialNumber = carte.pass_serial_number;
  const tmpDir = path.join(process.cwd(), APPLE_CERT_PATH, '.tmp', `ws-${serialNumber}`);

  try {
    fs.mkdirSync(tmpDir, { recursive: true });

    // Copier les images du template
    // Toutes les résolutions du gabarit sont copiées. Apple exige au minimum
    // icon.png en 29x29 et icon@2x.png en 58x58 : un pass dont l'icône n'a pas
    // les dimensions attendues est rejeté par iOS.
    const images = ['icon.png', 'icon@2x.png', 'icon@3x.png', 'logo.png', 'logo@2x.png', 'logo@3x.png'];
    for (const img of images) {
      const src = path.join(TEMPLATE_DIR, img);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(tmpDir, img));
      }
    }

    // Générer pass.json
    const template = getPassTemplate();
    const { type: carteType, config: typeConfig } = carteTypeService.getTypeConfig(commercant || {});
    // Lien de collecte d'avis (rating gate) au dos du pass — iOS le rend cliquable
    const avisLink = commercant?.module_avis_google && carte?.commercant_id
      ? `${API_URL}/api/avis/collecte/${carte.commercant_id}`
      : 'Merci de votre fidélité !';
    if (!template) throw new Error('Template pass.json introuvable');

    // Chercher le message de notif + le token d'auth (OBLIGATOIRE ≥16 chars,
    // sinon iOS rejette silencieusement le pass à l'ajout car webServiceURL est présent)
    let notifMessage = '';
    let authToken = (carte.apple_auth_token && carte.apple_auth_token.length >= 16)
      ? carte.apple_auth_token
      : '';
    try {
      const { data: carteDb } = await supabase
        .from('cartes')
        .select('*')
        .eq('pass_serial_number', serialNumber)
        .single();
      if (carteDb) {
        // Compléter la carte passée en paramètre avec l'état multi-types
        carte = { ...carteDb, ...carte, points: carte.points ?? carteDb.points,
          solde: carte.solde ?? carteDb.solde, total_depense: carte.total_depense ?? carteDb.total_depense,
          statut_palier: carte.statut_palier ?? carteDb.statut_palier,
          coupon_utilise: carte.coupon_utilise ?? carteDb.coupon_utilise };
      }
      if (carteDb?.last_notif_message) {
        notifMessage = `🎯 ${carteDb.last_notif_message}`;
      }
      if (!authToken && carteDb?.apple_auth_token && carteDb.apple_auth_token.length >= 16) {
        authToken = carteDb.apple_auth_token;
      }
      if (!authToken && carteDb?.id) {
        // Carte legacy sans token : en générer un et le persister
        authToken = crypto.randomBytes(16).toString('hex');
        const { error: tokenError } = await supabase
          .from('cartes')
          .update({ apple_auth_token: authToken })
          .eq('id', carteDb.id);
        if (tokenError) {
          console.error('[AppleWallet] Erreur persistance apple_auth_token:', tokenError.message);
        }
      }
    } catch (_) {
      // Non bloquant
    }

    // La couleur de fond est celle que le commerçant a choisie dans son
    // tableau de bord. La couleur du texte en découle : Apple n'ajuste rien
    // tout seul, un texte sombre sur fond sombre reste illisible sur la carte
    // du client sans qu'aucune erreur ne soit levée.
    const couleurFond = couleurFondCarte(commercant);
    const couleurTexte = couleurTexteLisible(
      couleurFond,
      commercant.carte_text_color,
      commercant.carte_text_color_auto !== false
    );

    // Les champs d'affichage sont calculés APRÈS la relecture de la carte en
    // base : sinon le pass part avec le compteur d'avant le dernier scan.
    const display = carteTypeService.displayFields({ type: carteType, config: typeConfig, carte, commercant });

    // Images du commerçant : logo, puis bandeau illustré (qui a besoin de
    // connaître les tampons et la couleur pour dessiner les pastilles).
    const imagesFaites = await preparerImagesCommercant(tmpDir, commercant, display, {
      fond: couleurFond,
      texte: couleurTexte,
    }) || {};

    const passData = JSON.parse(
      JSON.stringify(template)
        .replace(/\{\{SERIAL_NUMBER\}\}/g, serialNumber)
        .replace(/\{\{TEAM_IDENTIFIER\}\}/g, APPLE_TEAM_ID)
        .replace(/\{\{ORGANIZATION_NAME\}\}/g, commercant.nom_enseigne || 'Mon Commerce')
        .replace(/\{\{BACKGROUND_COLOR\}\}/g, versRgbApple(couleurFond))
        .replace(/\{\{FOREGROUND_COLOR\}\}/g, versRgbApple(couleurTexte, 'rgb(255, 255, 255)'))
        .replace(/\{\{LABEL_COLOR\}\}/g, versRgbApple(couleurTexte, 'rgb(255, 255, 255)'))
        .replace(/\{\{LOGO_TEXT\}\}/g, imagesFaites.logo ? '' : (commercant.nom_enseigne || ''))
        .replace(/\{\{BARCODE_TEXT\}\}/g, 'Scannez pour cumuler')
        .replace(/\{\{HEADER_LABEL\}\}/g, display.header_absent ? '' : display.header_label)
        .replace(/\{\{HEADER_VALUE\}\}/g, display.header_absent ? '' : display.header_value)
        .replace(/\{\{HEADER_CHANGE\}\}/g, display.header_change)
        .replace(/\{\{GAUCHE_LABEL\}\}/g, display.gauche_label)
        .replace(/\{\{GAUCHE_VALUE\}\}/g, display.gauche_value)
        .replace(/\{\{DROITE_LABEL\}\}/g, display.droite_label)
        .replace(/\{\{DROITE_VALUE\}\}/g, display.droite_value)
        .replace(/\{\{PROGRAMME_DESC\}\}/g, display.programme)
        .replace(/\{\{AVIS_LINK\}\}/g, avisLink)
        .replace(/\{\{ADDRESS\}\}/g, [commercant.adresse, commercant.ville].filter(Boolean).join(', ') || '')
        .replace(/\{\{RELEVANT_DATE\}\}/g, new Date().toISOString())
        .replace(/\{\{AUTH_TOKEN\}\}/g, authToken)
        .replace(/\{\{NOTIF_BODY\}\}/g, notifMessage)
    );

    // Géolocalisation Apple native : le pass s'affiche sur l'écran verrouillé
    // quand l'iPhone entre dans le rayon. maxDistance = rayon configuré par le
    // commerçant, relevantText = son message personnalisé.
    // Sans coordonnées, ces deux clés doivent DISPARAÎTRE du pass : Apple
    // rejette « locations: [] » (tableau vide) et « maxDistance » sans
    // locations. Le gabarit les déclare vides par défaut — il faut les retirer,
    // sinon tout commerçant sans géolocalisation obtient un pass invalide, que
    // iOS refuse avec « Safari ne peut pas télécharger ce fichier ».
    delete passData.locations;
    delete passData.maxDistance;

    // Quand le commerçant a un logo, son nom y figure déjà : le répéter à côté
    // le ferait tronquer au milieu (« Pharmacie… »). Une clé vide est en outre
    // refusée par iOS, donc on la retire plutôt que de la laisser vide.
    if (!passData.logoText) delete passData.logoText;

    // Nettoyage systématique : iOS rejette un pass contenant un champ sans
    // valeur exploitable, et le refus est silencieux — d'où l'importance de
    // ne laisser passer que des champs complets.
    const typeCarte = ['storeCard', 'coupon', 'eventTicket', 'boardingPass', 'generic']
      .find(t => passData[t]);
    if (typeCarte) {
      for (const zone of ['headerFields', 'primaryFields', 'secondaryFields', 'auxiliaryFields', 'backFields']) {
        if (!Array.isArray(passData[typeCarte][zone])) continue;
        passData[typeCarte][zone] = passData[typeCarte][zone]
          .filter(champ => {
            const valeur = champ && champ.value;
            return valeur !== undefined && valeur !== null && String(valeur).trim() !== '';
          })
          .map(champ => {
            // Un changeMessage doit contenir %@, sinon le champ est invalide
            if (champ.changeMessage && !String(champ.changeMessage).includes('%@')) {
              const { changeMessage, ...reste } = champ;
              return reste;
            }
            return champ;
          });
        if (passData[typeCarte][zone].length === 0) delete passData[typeCarte][zone];
      }
    }

    // Format moderne du code-barres, en plus de l'ancien pour les vieux iOS
    if (passData.barcode && !passData.barcodes) {
      passData.barcodes = [passData.barcode];
    }

    // Une date mal formée invalide le pass
    if (passData.relevantDate && isNaN(Date.parse(passData.relevantDate))) {
      delete passData.relevantDate;
    }

    if (commercant.module_geolocalisation !== false && commercant.latitude && commercant.longitude) {
      const rayon = parseInt(commercant.rayon_geoloc_metres) || 200;
      passData.locations = [{
        latitude: parseFloat(commercant.latitude),
        longitude: parseFloat(commercant.longitude),
        relevantText: commercant.geoloc_message
          || `🎁 ${commercant.nom_enseigne || 'Votre commerce'} : votre carte de fidélité vous attend !`,
      }];
      // Rayon de déclenchement (Apple borne en pratique entre ~100m et 1km)
      passData.maxDistance = Math.min(Math.max(rayon, 50), 1000);
    }

    fs.writeFileSync(path.join(tmpDir, 'pass.json'), JSON.stringify(passData, null, 2));

    // Manifest.json
    const manifest = {};
    const files = fs.readdirSync(tmpDir).filter(f => f !== 'manifest.json');
    files.sort().forEach(f => {
      manifest[f] = sha1(path.join(tmpDir, f));
    });
    // La signature est DÉTACHÉE : iOS recalcule le digest à partir du
    // manifest.json contenu dans le zip et le compare à celui de la signature.
    // Les deux doivent donc porter sur exactement les mêmes octets. On sérialise
    // une seule fois et on réutilise cette chaîne pour l'écriture ET la
    // signature — l'écrire indenté puis signer la version compacte produit deux
    // digests différents, et le pass est rejeté sans message.
    const manifestJson = JSON.stringify(manifest, null, 2);
    fs.writeFileSync(path.join(tmpDir, 'manifest.json'), manifestJson);

    // Signature
    const signerCertPem = loadCert('APPLE_SIGNER_CERT_BASE64', 'signerCert.pem');
    const signerKeyPem = loadCert('APPLE_SIGNER_KEY_BASE64', 'signerKey.pem');
    if (!signerCertPem || !signerKeyPem) throw new Error('Certificats manquants');

    // Générer une signature PKCS#7 (CMS) détachée — exigé par Apple Wallet
    const wwdrPem = loadCert('APPLE_WWDR_BASE64', 'wwdr.pem');
    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(manifestJson, 'utf8');
    p7.addCertificate(forge.pki.certificateFromPem(signerCertPem));
    if (wwdrPem) p7.addCertificate(forge.pki.certificateFromPem(wwdrPem));
    p7.addSigner({
      key: forge.pki.privateKeyFromPem(signerKeyPem),
      certificate: forge.pki.certificateFromPem(signerCertPem),
      digestAlgorithm: forge.pki.oids.sha256,
      // Sans ces trois attributs, node-forge produit une signature dont le champ
      // auth_attr est ABSENT. PassKit refuse alors le pass sans aucun message :
      // Safari se contente de « ne peut pas télécharger ce fichier ». La
      // signature est pourtant cryptographiquement valide — c'est la structure
      // CMS qui est incomplète, ce qui rend le diagnostic trompeur.
      // messageDigest et signingTime sont calculés par forge au moment du sign().
      authenticatedAttributes: [
        { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
        { type: forge.pki.oids.messageDigest },
        { type: forge.pki.oids.signingTime },
      ],
    });
    p7.sign({ detached: true });
    const signature = Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
    fs.writeFileSync(path.join(tmpDir, 'signature'), signature);

    // Zipper
    const pkpassPath = path.join(process.cwd(), APPLE_CERT_PATH, '.tmp', `ws-${serialNumber}.pkpass`);
    const output = fs.createWriteStream(pkpassPath);
    const archive = new archiver.ZipArchive({ zlib: { level: 9 } });

    await new Promise((resolve, reject) => {
      output.on('close', resolve);
      archive.on('error', reject);
      archive.pipe(output);

      // Le zip doit contenir EXACTEMENT les fichiers listés dans le manifest,
      // sinon Apple rejette le pass. On repart donc du contenu réel du dossier
      // (il inclut le logo personnalisé du commerçant).
      const fichiersReels = fs.readdirSync(tmpDir)
        .filter(f => f !== 'manifest.json' && f !== 'signature');
      const orderedFiles = ['pass.json', ...fichiersReels.filter(f => f !== 'pass.json'), 'manifest.json', 'signature'];
      for (const f of orderedFiles) {
        const fp = path.join(tmpDir, f);
        if (fs.existsSync(fp)) {
          archive.file(fp, { name: f });
        }
      }
      archive.finalize();
    });

    // Lire le buffer
    const buffer = fs.readFileSync(pkpassPath);

    // Nettoyer
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(pkpassPath, { recursive: true, force: true });

    return buffer;
  } catch (error) {
    console.error('[AppleWallet] generatePkpassBuffer error:', error.message);
    if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
    return null;
  }
}

module.exports = {
  APPLE_PASS_TYPE_ID,
  isConfigured,
  generateSaveUrl,
  servePkpass,
  updatePoints,
  notifyPush,
  generatePkpassBuffer,
};