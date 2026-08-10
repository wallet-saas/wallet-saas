/**
 * Stamply — Aperçu de la carte de fidélité.
 *
 * Règle de ce fichier : n'afficher QUE ce que le téléphone du client saura
 * afficher. Les libellés et les couleurs ne sont pas décidés ici, ils sont
 * demandés au serveur (/api/wallet/apercu-champs), qui les calcule avec la
 * fonction qui remplit réellement le pass Apple et la carte Google.
 *
 * Ce qui reste volontairement absent de l'aperçu, parce qu'aucun des deux
 * Wallets ne sait le faire :
 *   - dégradé de couleur (une couleur unie, et une seule)
 *   - image de fond sur Apple (Google l'accepte, Apple non)
 *   - police personnalisée (le téléphone impose la sienne)
 *   - grille de pastilles placée librement (les champs vont dans des zones fixes)
 */

import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { walletApi, ApercuChamps } from '@/services/api';

export type CardFormat = 'google' | 'apple';

interface CardDesign {
  background_image_url: string;
  logo_url: string;
  couleur_carte: string;
  font_family: 'sans' | 'serif' | 'script' | 'mono';
  text_color: string;
  text_color_auto: boolean;
  overlay_opacity: number;
  overlay_color: string;
  overlay_type: 'solid' | 'gradient';
  overlay_gradient_color2: string;
  overlay_gradient_direction: 'horizontal' | 'vertical' | 'diagonal';
}

interface CardData {
  commercantNom: string;
  programmeNom: string;
  clientNom: string;
  tamponsActuels: number;
  tamponsPalier: number;
  carteType?: string;
  typeConfig?: Record<string, any>;
  recompense: string;
  qrValue: string;
}

interface PremiumCardPreviewProps {
  format: CardFormat;
  design: CardDesign;
  data?: Partial<CardData>;
  className?: string;
}

const DONNEES_DEFAUT: CardData = {
  commercantNom: 'Ma Boutique',
  programmeNom: 'Carte de fidélité',
  clientNom: 'Jean Dupont',
  tamponsActuels: 7,
  tamponsPalier: 10,
  recompense: '1 café offert',
  qrValue: 'stamply://client/test-uuid-1234',
};

/**
 * Demande au serveur les champs exacts de la carte.
 *
 * Attendre le serveur coûte quelques centaines de millisecondes, mais c'est le
 * prix de la seule promesse qui compte : ce que le commerçant voit ici est ce
 * que son client recevra.
 */
function useChampsCarte(design: CardDesign, data: CardData) {
  const [champs, setChamps] = useState<ApercuChamps | null>(null);
  const [erreur, setErreur] = useState(false);

  const signature = JSON.stringify({
    carte_type: data.carteType || 'tampons',
    carte_type_config: data.typeConfig || {},
    points_recompense: data.tamponsPalier,
    nom_enseigne: data.commercantNom,
    couleur_carte: design.couleur_carte,
    couleur_texte: design.text_color,
    couleur_texte_auto: design.text_color_auto,
    points: data.tamponsActuels,
    visites: data.tamponsActuels,
  });

  useEffect(() => {
    let annule = false;
    const minuteur = setTimeout(async () => {
      try {
        const resultat = await walletApi.apercuChamps(JSON.parse(signature));
        if (!annule) { setChamps(resultat); setErreur(false); }
      } catch {
        if (!annule) setErreur(true);
      }
    }, 300);
    return () => { annule = true; clearTimeout(minuteur); };
  }, [signature]);

  return { champs, erreur };
}

export function PremiumCardPreview({ format, design, data, className = '' }: PremiumCardPreviewProps) {
  const donnees: CardData = { ...DONNEES_DEFAUT, ...(data || {}) };
  const { champs, erreur } = useChampsCarte(design, donnees);

  // Aucun libellé inventé en secours : afficher une carte approximative
  // reviendrait à promettre au commerçant un rendu qu'il n'aura pas.
  if (erreur && !champs) {
    return (
      <div className={`mx-auto rounded-[18px] border border-dashed border-gray-300 bg-gray-50 p-6 text-center ${className}`} style={{ width: 320 }}>
        <p className="text-sm text-gray-500">Aperçu momentanément indisponible.</p>
        <p className="text-xs text-gray-400 mt-1">
          Nous préférons ne rien afficher plutôt qu'une carte qui ne serait pas la vôtre.
        </p>
      </div>
    );
  }

  if (!champs) {
    return (
      <div className={`mx-auto rounded-[18px] bg-gray-100 animate-pulse ${className}`}
        style={{ width: 320, height: format === 'apple' ? 460 : 430 }} />
    );
  }

  return format === 'apple'
    ? <CarteApple design={design} donnees={donnees} champs={champs} className={className} />
    : <CarteGoogle design={design} donnees={donnees} champs={champs} className={className} />;
}

interface RenduProps {
  design: CardDesign;
  donnees: CardData;
  champs: ApercuChamps;
  className: string;
}

/** Logo du commerce, ou son initiale tant qu'aucun logo n'a été envoyé. */
function Logo({ url, nom, rond }: { url: string; nom: string; rond?: boolean }) {
  const forme = rond ? 'rounded-full' : 'rounded-lg';
  if (url) {
    return <img src={url} alt="" className={`w-9 h-9 ${forme} object-cover flex-shrink-0 bg-white/20`} />;
  }
  return (
    <div className={`w-9 h-9 ${forme} bg-white/25 flex items-center justify-center flex-shrink-0 text-sm font-bold`}>
      {(nom || '?').charAt(0).toUpperCase()}
    </div>
  );
}

/**
 * Apple Wallet — storeCard.
 * L'ordre est imposé par iOS : logo et nom du commerce en haut, champ principal,
 * puis les champs secondaires, puis le code QR tout en bas.
 */
function CarteApple({ design, donnees, champs, className }: RenduProps) {
  return (
    <div className={`mx-auto ${className}`} style={{ width: 320 }}>
      <div className="rounded-[18px] overflow-hidden shadow-2xl"
        style={{ backgroundColor: champs.couleur_fond, color: champs.couleur_texte }}>

        <div className="flex items-center gap-2.5 px-4 pt-4 pb-2">
          <Logo url={design.logo_url} nom={donnees.commercantNom} />
          {/* iOS tronque ce texte : la largeur restante dépend du logo. */}
          <h3 className="text-[15px] font-semibold truncate">{champs.logo_texte}</h3>
        </div>

        <div className="px-4 pt-5 pb-1">
          <div className="text-[19px] font-semibold leading-tight break-words">{champs.header_value}</div>
          <div className="text-[10px] uppercase tracking-[0.12em] opacity-75 mt-1">{champs.header_label}</div>
        </div>

        <div className="flex items-start justify-between gap-4 px-4 pt-4 pb-1">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-[0.12em] opacity-75">{champs.second_label}</div>
            <div className="text-[17px] font-medium truncate">{champs.second_value}</div>
          </div>
          <div className="text-right flex-shrink-0">
            <div className="text-[10px] uppercase tracking-[0.12em] opacity-75">{champs.visites_label}</div>
            <div className="text-[17px] font-medium">{champs.visites_valeur}</div>
          </div>
        </div>

        <div className="flex justify-center px-4 pt-6 pb-6">
          <div className="bg-white rounded-xl p-3">
            <QRCodeSVG value={donnees.qrValue} size={124} level="M" />
            <p className="text-[9px] text-gray-700 text-center mt-1.5">{champs.code_barre_texte}</p>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-gray-500 mt-2 leading-snug">
        Apple Wallet n'affiche qu'une couleur unie : ni dégradé, ni image de fond,
        ni police personnalisée. La couleur du texte est choisie automatiquement
        pour rester lisible sur votre couleur.
      </p>
    </div>
  );
}

/** Google Wallet — carte de fidélité. L'image de fond y est possible (heroImage). */
function CarteGoogle({ design, donnees, champs, className }: RenduProps) {
  return (
    <div className={`mx-auto ${className}`} style={{ width: 320 }}>
      <div className="rounded-[18px] overflow-hidden shadow-2xl"
        style={{ backgroundColor: champs.couleur_fond, color: champs.couleur_texte }}>

        <div className="flex items-center gap-2.5 px-4 pt-4 pb-1">
          <Logo url={design.logo_url} nom={donnees.commercantNom} rond />
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold truncate">{champs.logo_texte}</h3>
            <p className="text-[9px] uppercase tracking-[0.15em] opacity-70 truncate">{donnees.programmeNom}</p>
          </div>
        </div>

        <div className="flex items-start justify-between gap-4 px-4 pt-4">
          <div className="min-w-0">
            <div className="text-[9px] uppercase tracking-[0.12em] opacity-70">{champs.header_label}</div>
            <div className="text-[18px] font-semibold break-words">{champs.header_value}</div>
          </div>
          <div className="min-w-0 text-right">
            <div className="text-[9px] uppercase tracking-[0.12em] opacity-70">{champs.second_label}</div>
            <div className="text-[18px] font-semibold truncate">{champs.second_value}</div>
          </div>
        </div>

        <div className="flex justify-center px-4 pt-5 pb-5">
          <div className="bg-white rounded-xl p-3">
            <QRCodeSVG value={donnees.qrValue} size={116} level="M" />
          </div>
        </div>

        {design.background_image_url && (
          <div className="h-24 bg-cover bg-center" style={{ backgroundImage: `url(${design.background_image_url})` }} />
        )}
      </div>

      <p className="text-[11px] text-gray-500 mt-2 leading-snug">
        Google Wallet affiche une couleur unie et, en bas de carte, votre image
        de fond. Le dégradé et la police personnalisée n'y sont pas repris.
      </p>
    </div>
  );
}
