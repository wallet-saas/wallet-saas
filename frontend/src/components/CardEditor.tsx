/**
 * Stamply Card Editor — Éditeur visuel de carte de fidélité premium
 * 
 * Permet au commerçant de personnaliser sa carte avec :
 * - Image de fond (upload)
 * - Logo (upload)
 * - Couleur de la carte (couleur unie : la seule que les Wallets acceptent)
 * - Couleur du texte, déduite du fond par défaut
 * - Aperçu fidèle : les libellés viennent du serveur, pas d'une copie locale
 */

import { useState, useRef, useCallback } from 'react';
import { Upload, X, Image, Type, Palette, AlertTriangle, ChevronDown } from 'lucide-react';
import { PremiumCardPreview, CardFormat } from './PremiumCardPreview';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CardDesign {
  // Images
  background_image_url: string;
  logo_url: string;
  
  // Texte
  font_family: 'sans' | 'serif' | 'script' | 'mono';
  text_color: string;
  text_color_auto: boolean;
  
  // Couleur de la carte — c'est CETTE couleur que le client verra dans son Wallet
  couleur_carte: string;

  // Habillage de l'aperçu web uniquement (aucun Wallet ne sait l'afficher)
  overlay_opacity: number;
  overlay_color: string;
  overlay_type: 'solid' | 'gradient';
  overlay_gradient_color2: string;
  overlay_gradient_direction: 'horizontal' | 'vertical' | 'diagonal';
}

const PROGRAMME_LABELS: Record<string, string> = {
  points: 'Carte de points',
  tampons: 'Carte à tampons',
  cashback: 'Cashback',
  remise: 'Remise à paliers',
  carte_cadeau: 'Carte cadeau',
  membre: 'Carte de membre',
  coupon: 'Coupon rabais',
};

// Libellés affichés par défaut sur la carte, par programme
const LIBELLES_DEFAUT: Record<string, [string, string]> = {
  tampons: ['VOS TAMPONS', "JUSQU'À LA RÉCOMPENSE"],
  points: ['POINTS', 'PROCHAIN CADEAU À'],
  cashback: ['CAGNOTTE', 'CASHBACK'],
  remise: ['STATUT', 'REMISE ACTUELLE'],
  carte_cadeau: ['SOLDE', 'CARTE CADEAU'],
  membre: ['STATUT', 'MEMBRE'],
  coupon: ['COUPON', 'OFFRE'],
};

// Types dont le compteur repose sur points/palier (les autres sont pilotés par le solde ou le statut)
const COMPTEUR_TYPES = ['tampons', 'points'];

export interface CardProgramData {
  commercantNom: string;
  programmeNom: string;
  clientNom: string;
  tamponsActuels: number;
  tamponsPalier: number;
  carteType?: string;
  typeConfig?: Record<string, any>;
  recompense: string;
}

export const DEFAULT_CARD_DESIGN: CardDesign = {
  background_image_url: '',
  logo_url: '',
  font_family: 'sans',
  text_color: '#FFFFFF',
  text_color_auto: true,
  couleur_carte: '#6366f1',
  overlay_opacity: 40,
  overlay_color: '#000000',
  overlay_type: 'solid',
  overlay_gradient_color2: '#1a1a2e',
  overlay_gradient_direction: 'diagonal',
};

// Couleurs proposees d'office : un commercant n'a pas a chercher un code
// hexadecimal pour habiller sa carte.
const COULEURS_SUGGEREES = [
  { valeur: '#6366f1', nom: 'Indigo' },
  { valeur: '#16a34a', nom: 'Vert' },
  { valeur: '#0ea5e9', nom: 'Bleu' },
  { valeur: '#dc2626', nom: 'Rouge' },
  { valeur: '#ea580c', nom: 'Orange' },
  { valeur: '#7c3aed', nom: 'Violet' },
  { valeur: '#0f766e', nom: 'Sarcelle' },
  { valeur: '#1f2937', nom: 'Anthracite' },
];

export const DEFAULT_CARD_DATA: CardProgramData = {
  commercantNom: 'Ma Boutique',
  programmeNom: 'Carte de fidélité',
  clientNom: 'Jean Dupont',
  tamponsActuels: 7,
  tamponsPalier: 10,
  recompense: '1 café offert',
};

export const FONT_OPTIONS = [
  { value: 'sans', label: 'Moderne', className: 'font-sans' },
  { value: 'serif', label: 'Classique', className: 'font-serif' },
  { value: 'script', label: 'Élégant', className: 'font-serif italic' },
  { value: 'mono', label: 'Techno', className: 'font-mono' },
] as const;

// ─── Component ───────────────────────────────────────────────────────────────

interface CardEditorProps {
  design: CardDesign;
  onChange: (design: CardDesign) => void;
  cardData: CardProgramData;
  onCardDataChange: (data: CardProgramData) => void;
  onImageUpload: (file: File, type: 'background' | 'logo') => Promise<string>;
  isUploading?: boolean;
  readOnly?: boolean;
}

export function CardEditor({ design, onChange, cardData, onCardDataChange, onImageUpload, isUploading, readOnly }: CardEditorProps) {
  const bgInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [activeSection, setActiveSection] = useState<string>('images');
  const [previewFormat, setPreviewFormat] = useState<CardFormat>('google');
  const [showGWWarning, setShowGWWarning] = useState(false);

  const update = useCallback((partial: Partial<CardDesign>) => {
    onChange({ ...design, ...partial });
  }, [design, onChange]);

  const updateData = useCallback((partial: Partial<CardProgramData>) => {
    onCardDataChange({ ...cardData, ...partial });
  }, [cardData, onCardDataChange]);

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await onImageUpload(file, 'background');
      update({ background_image_url: url });
    } catch (err) {
      console.error('Erreur upload fond:', err);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await onImageUpload(file, 'logo');
      update({ logo_url: url });
    } catch (err) {
      console.error('Erreur upload logo:', err);
    }
  };

  const sections = [
    { id: 'images', label: 'Images', icon: Image },
    { id: 'text', label: 'Texte', icon: Type },
    { id: 'overlay', label: 'Couleurs', icon: Palette },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      {/* ── Panneau d'édition (3/5) ──────────────────────────────────── */}
      <div className="lg:col-span-2 space-y-4">
        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveSection(id)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                activeSection === id
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        {/* Section: Images */}
        {activeSection === 'images' && (
          <div className="space-y-4 bg-white rounded-xl p-5 border border-gray-200">
            {/* Background Image */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Photo de la carte
              </label>
              <p className="text-xs text-gray-500 mb-3">
                La bande illustrée sous votre logo. C'est elle qui donne son allure à la carte.
                Sur un programme à tampons, les pastilles se posent dessus.
                Format recommandé : 1200×400px (bande large).
              </p>
              <div
                onClick={() => !readOnly && bgInputRef.current?.click()}
                className={`relative border-2 border-dashed rounded-xl overflow-hidden cursor-pointer transition-all hover:border-indigo-400 ${
                  design.background_image_url ? 'border-indigo-300' : 'border-gray-300'
                } ${readOnly ? 'cursor-default' : ''}`}
              >
                {design.background_image_url ? (
                  <div className="relative aspect-[16/10]">
                    <img src={design.background_image_url} alt="Fond carte" className="w-full h-full object-cover" />
                    {!readOnly && (
                      <button
                        onClick={(e) => { e.stopPropagation(); update({ background_image_url: '' }); }}
                        className="absolute top-2 right-2 p-1.5 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-8 text-gray-400">
                    <Upload className="w-8 h-8 mb-2" />
                    <span className="text-sm font-medium">Cliquez pour uploader</span>
                    <span className="text-xs mt-1">JPG, PNG, WebP — Max 5MB</span>
                  </div>
                )}
              </div>
              <input ref={bgInputRef} type="file" accept="image/*" onChange={handleBgUpload} className="hidden" disabled={readOnly} />
            </div>

            {/* Logo */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Logo du commerce
              </label>
              <p className="text-xs text-gray-500 mb-3">
                Affiché en haut à gauche. Format carré recommandé.
              </p>
              <div className="flex items-center gap-4">
                <div
                  onClick={() => !readOnly && logoInputRef.current?.click()}
                  className={`relative w-20 h-20 border-2 border-dashed rounded-xl overflow-hidden cursor-pointer transition-all hover:border-indigo-400 flex-shrink-0 ${
                    design.logo_url ? 'border-indigo-300' : 'border-gray-300'
                  } ${readOnly ? 'cursor-default' : ''}`}
                >
                  {design.logo_url ? (
                    <img src={design.logo_url} alt="Logo" className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-gray-400">
                      <Image className="w-5 h-5" />
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  {design.logo_url && !readOnly && (
                    <button onClick={() => update({ logo_url: '' })} className="text-xs text-red-500 hover:text-red-600 flex items-center gap-1">
                      <X className="w-3 h-3" /> Supprimer
                    </button>
                  )}
                </div>
              </div>
              <input ref={logoInputRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" disabled={readOnly} />
            </div>
          </div>
        )}

        {/* Section: Texte */}
        {activeSection === 'text' && (
          <div className="space-y-4 bg-white rounded-xl p-5 border border-gray-200">
            {/* Police */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Police d'écriture — aperçu du site uniquement
              </label>
              <div className="grid grid-cols-2 gap-2">
                {FONT_OPTIONS.map((font) => (
                  <button
                    key={font.value}
                    onClick={() => !readOnly && update({ font_family: font.value })}
                    className={`px-4 py-3 rounded-lg border-2 text-sm transition-all ${
                      design.font_family === font.value
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300'
                    } ${readOnly ? 'cursor-default' : ''}`}
                  >
                    <span className={font.className}>{font.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Couleur texte */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Couleur du texte
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={design.text_color}
                  onChange={(e) => !readOnly && update({ text_color: e.target.value, text_color_auto: false })}
                  className="w-10 h-10 rounded-lg border border-gray-300 cursor-pointer"
                  disabled={readOnly}
                />
                <span className="text-sm text-gray-500 font-mono">{design.text_color}</span>
                <div className="flex gap-1.5 ml-auto">
                  {['#FFFFFF', '#000000', '#FFD700', '#FF6B6B', '#4ECDC4'].map((color) => (
                    <button
                      key={color}
                      onClick={() => !readOnly && update({ text_color: color, text_color_auto: false })}
                      className={`w-7 h-7 rounded-md border-2 transition-all ${
                        design.text_color === color && !design.text_color_auto
                          ? 'border-indigo-500 scale-110'
                          : 'border-gray-200 hover:scale-105'
                      } ${readOnly ? 'cursor-default' : ''}`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 mt-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.text_color_auto}
                  onChange={(e) => !readOnly && update({ text_color_auto: e.target.checked })}
                  className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                  disabled={readOnly}
                />
                <span className="text-sm text-gray-600">
                  Auto-détecter clair/foncé selon le fond
                </span>
              </label>
            </div>
          </div>
        )}

        {/* Section: Couleurs de la carte */}
        {activeSection === 'overlay' && (
          <div className="space-y-4 bg-white rounded-xl p-5 border border-gray-200">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Couleur de la carte
              </label>
              <p className="text-xs text-gray-500 mb-3">
                C'est la couleur que votre client verra dans Apple Wallet et Google Wallet.
                Les deux n'acceptent qu'une seule couleur unie, sans dégradé.
              </p>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={design.couleur_carte}
                  onChange={(e) => !readOnly && update({ couleur_carte: e.target.value })}
                  className="w-12 h-12 rounded-lg border border-gray-300 cursor-pointer"
                  disabled={readOnly}
                />
                <span className="text-sm text-gray-500 font-mono">{design.couleur_carte}</span>
              </div>

              <div className="flex flex-wrap gap-2 mt-3">
                {COULEURS_SUGGEREES.map(({ valeur, nom }) => (
                  <button
                    key={valeur}
                    type="button"
                    title={nom}
                    onClick={() => !readOnly && update({ couleur_carte: valeur })}
                    className={`w-8 h-8 rounded-full border-2 transition-all ${
                      design.couleur_carte.toLowerCase() === valeur ? 'border-gray-900 scale-110' : 'border-white shadow'
                    }`}
                    style={{ backgroundColor: valeur }}
                    disabled={readOnly}
                  />
                ))}
              </div>
            </div>

          </div>
        )}

        {/* Ce que les Wallets ne savent pas afficher */}
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-xs font-semibold text-amber-700">Ce que les Wallets ne savent pas afficher</p>
              <p className="text-xs text-amber-600 mt-1">
                Apple Wallet et Google Wallet imposent la disposition des textes et la police du
                téléphone. Vous choisissez le logo, la photo et la couleur — le reste est fixe,
                et c'est ce qui rend la carte lisible en trois secondes au comptoir.
              </p>
            </div>
          </div>
        </div>

        {isUploading && (
          <div className="flex items-center gap-2 text-sm text-indigo-600">
            <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            Upload en cours...
          </div>
        )}
      </div>

      {/* ── Aperçu en temps réel (2/5) ────────────────────────────────── */}
      <div className="lg:col-span-3 lg:sticky lg:top-4 lg:self-start space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-gray-700 flex items-center gap-2">
            <Palette className="w-4 h-4" />
            Aperçu en temps réel
          </div>
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
            <button onClick={() => setPreviewFormat('google')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${previewFormat === 'google' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              Google Wallet
            </button>
            <button onClick={() => setPreviewFormat('apple')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${previewFormat === 'apple' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              Apple Wallet
            </button>
          </div>
        </div>
        <PremiumCardPreview format={previewFormat} design={design} data={cardData} />

        {cardData.carteType && cardData.carteType !== 'tampons' && (
          <div className="rounded-lg bg-indigo-50 border border-indigo-100 px-3 py-2 text-xs text-indigo-700">
            Aperçu du programme « {PROGRAMME_LABELS[cardData.carteType] || cardData.carteType} » —
            le compteur affiché s'adapte automatiquement au programme choisi.
          </div>
        )}

        {/* Données de la carte — modifiables */}
        <div className="bg-white rounded-xl p-4 border border-gray-200">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
            Textes affichés sur la carte
          </p>
          <p className="text-xs text-gray-400 mb-3">
            Ces libellés s'adaptent au programme « {PROGRAMME_LABELS[cardData.carteType || 'tampons']} ».
            Vous pouvez les réécrire comme vous voulez.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nom du commerce</label>
              <input
                type="text"
                value={cardData.commercantNom}
                onChange={(e) => !readOnly && updateData({ commercantNom: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-800"
                disabled={readOnly}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nom du programme</label>
              <input
                type="text"
                value={cardData.programmeNom}
                onChange={(e) => !readOnly && updateData({ programmeNom: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-800"
                disabled={readOnly}
              />
            </div>

            {/* Les deux libellés du compteur — ils changent selon le programme */}
            <div>
              <label className="block text-xs text-gray-500 mb-1">
                Libellé principal
              </label>
              <input
                type="text"
                value={(cardData.typeConfig?.label_principal) ?? ''}
                placeholder={LIBELLES_DEFAUT[cardData.carteType || 'tampons']?.[0]}
                onChange={(e) => !readOnly && updateData({
                  typeConfig: { ...(cardData.typeConfig || {}), label_principal: e.target.value },
                } as any)}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-800"
                disabled={readOnly}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">
                Libellé secondaire
              </label>
              <input
                type="text"
                value={(cardData.typeConfig?.label_secondaire) ?? ''}
                placeholder={LIBELLES_DEFAUT[cardData.carteType || 'tampons']?.[1]}
                onChange={(e) => !readOnly && updateData({
                  typeConfig: { ...(cardData.typeConfig || {}), label_secondaire: e.target.value },
                } as any)}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-800"
                disabled={readOnly}
              />
            </div>

            <div>
              <label className="block text-xs text-gray-500 mb-1">Récompense annoncée</label>
              <input
                type="text"
                value={cardData.recompense}
                onChange={(e) => !readOnly && updateData({ recompense: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-800"
                disabled={readOnly}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Prénom du client (aperçu)</label>
              <input
                type="text"
                value={cardData.clientNom}
                onChange={(e) => !readOnly && updateData({ clientNom: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-800"
                disabled={readOnly}
              />
            </div>
          </div>

          <p className="text-xs text-gray-400 mt-3">
            Les valeurs (points, tampons, solde…) se remplissent automatiquement
            selon le compteur de chaque client. Le nombre de tampons ou le seuil de
            récompense se règlent dans « Programme de fidélité ».
          </p>
        </div>
      </div>
    </div>
  );
}
