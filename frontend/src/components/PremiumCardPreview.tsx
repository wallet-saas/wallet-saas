/**
 * Stamply — Aperçu de la carte de fidélité.
 *
 * L'aperçu reproduit la disposition imposée par Apple Wallet et Google Wallet,
 * qui est la même pour les sept programmes :
 *
 *   ┌───────────────────────────────┐
 *   │ logo                 COMPTEUR │  ← en-tête
 *   │ ▓▓▓▓▓ bandeau illustré ▓▓▓▓▓ │  ← photo du commerce (+ pastilles)
 *   │ GAUCHE            DROITE      │  ← deux informations
 *   │          [ QR code ]          │
 *   └───────────────────────────────┘
 *
 * Le commerçant choisit son logo, sa photo et sa couleur. Les textes restent
 * toujours à la même place, et ils sont calculés par le serveur
 * (/api/wallet/apercu-champs) avec la fonction qui remplit vraiment la carte.
 * Rien n'est recopié ici : c'est ce qui garantit que l'aperçu ne ment pas.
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
  tamponsActuels: 4,
  tamponsPalier: 10,
  recompense: '1 café offert',
  qrValue: 'stamply://client/test-uuid-1234',
};

const LARGEUR = 320;

/** Luminance perçue, même règle que le serveur. */
function luminance(couleur: string): number {
  const hex = (couleur || '').replace('#', '');
  const complet = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(complet)) return 0;
  const r = parseInt(complet.slice(0, 2), 16);
  const v = parseInt(complet.slice(2, 4), 16);
  const b = parseInt(complet.slice(4, 6), 16);
  return (0.299 * r + 0.587 * v + 0.114 * b) / 255;
}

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
    client_nom: data.clientNom,
    couleur_carte: design.couleur_carte,
    couleur_texte: design.text_color,
    couleur_texte_auto: design.text_color_auto,
    points: data.tamponsActuels,
    visites: data.tamponsActuels,
    solde: 23.5,
    total_depense: 1250,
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
      <div className={`mx-auto rounded-[18px] border border-dashed border-gray-300 bg-gray-50 p-6 text-center ${className}`} style={{ width: LARGEUR }}>
        <p className="text-sm text-gray-500">Aperçu momentanément indisponible.</p>
        <p className="text-xs text-gray-400 mt-1">
          Nous préférons ne rien afficher plutôt qu'une carte qui ne serait pas la vôtre.
        </p>
      </div>
    );
  }

  if (!champs) {
    return <div className={`mx-auto rounded-[18px] bg-gray-100 animate-pulse ${className}`} style={{ width: LARGEUR, height: 430 }} />;
  }

  return (
    <div className={`mx-auto ${className}`} style={{ width: LARGEUR }}>
      <Carte format={format} design={design} donnees={donnees} champs={champs} />
      <p className="text-[11px] text-gray-500 mt-2 leading-snug">
        {format === 'apple'
          ? "Apple Wallet impose cette disposition et la police du téléphone. Vous choisissez le logo, la photo et la couleur."
          : "Google Wallet reprend la même carte. Les pastilles de tampons y sont remplacées par un compteur chiffré."}
      </p>
    </div>
  );
}

/** Rangée de pastilles, dessinée comme le serveur l'incruste sur la photo. */
function Pastilles({ tampons, couleurFond }: { tampons: NonNullable<ApercuChamps['tampons']>; couleurFond: string }) {
  const nombre = Math.max(1, Math.min(tampons.requis || 10, 20));
  const rangees = nombre > 5 ? 2 : 1;
  const parRangee = Math.ceil(nombre / rangees);
  const diametre = Math.min(44, Math.floor((LARGEUR - 20) / parRangee) - 5);
  const encre = luminance(couleurFond) < 0.75 ? couleurFond : '#333333';
  const trace = tampons.trace;

  return (
    <div className="absolute inset-0 flex flex-col justify-center gap-1.5">
      {Array.from({ length: rangees }).map((_, rangee) => (
        <div key={rangee} className="flex justify-center gap-1.5">
          {Array.from({ length: parRangee }).map((_, colonne) => {
            const index = rangee * parRangee + colonne;
            if (index >= nombre) return null;
            const rempli = index < tampons.acquis;
            return (
              <div
                key={index}
                className="rounded-full flex items-center justify-center"
                style={{
                  width: diametre,
                  height: diametre,
                  backgroundColor: rempli ? 'rgba(255,255,255,0.96)' : 'rgba(255,255,255,0.28)',
                  border: `2px solid rgba(255,255,255,${rempli ? 1 : 0.65})`,
                }}
              >
                <svg viewBox="0 0 24 24" width={diametre * 0.62} height={diametre * 0.62}>
                  <path d={trace} fill={rempli ? encre : 'rgba(120,120,120,0.75)'} />
                </svg>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Carte({ format, design, donnees, champs }: {
  format: CardFormat; design: CardDesign; donnees: CardData; champs: ApercuChamps;
}) {
  const clair = luminance(champs.couleur_fond) > 0.6;
  const bandeau = design.background_image_url || champs.tampons;
  const teinteBandeau = clair ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.10)';

  return (
    <div className="rounded-[18px] overflow-hidden shadow-2xl"
      style={{ backgroundColor: champs.couleur_fond, color: champs.couleur_texte }}>

      {/* En-tête : logo à gauche, compteur à droite */}
      <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ minHeight: 56 }}>
        {design.logo_url ? (
          <img src={design.logo_url} alt="" className="max-h-9 max-w-[160px] object-contain" />
        ) : (
          <span className="text-[15px] font-semibold truncate">{champs.logo_texte}</span>
        )}
        {champs.header_value && (
          <div className="text-right flex-shrink-0">
            <div className="text-[9px] uppercase tracking-[0.1em] opacity-75">{champs.header_label}</div>
            <div className="text-[22px] font-semibold leading-none mt-0.5">{champs.header_value}</div>
          </div>
        )}
      </div>

      {/* Bandeau illustré */}
      {bandeau && (
        <div className="relative w-full" style={{ height: LARGEUR * (123 / 375) }}>
          {design.background_image_url
            ? <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${design.background_image_url})` }} />
            : <div className="absolute inset-0" style={{ background: teinteBandeau }} />}
          {champs.tampons && format === 'apple' && (
            <Pastilles tampons={champs.tampons} couleurFond={champs.couleur_fond} />
          )}
        </div>
      )}

      {/* Deux informations */}
      <div className="flex items-start justify-between gap-4 px-4 pt-3">
        <div className="min-w-0">
          <div className="text-[9px] uppercase tracking-[0.1em] opacity-75 truncate">{champs.gauche_label}</div>
          <div className="text-[18px] font-medium truncate">{champs.gauche_value}</div>
        </div>
        <div className="min-w-0 text-right">
          <div className="text-[9px] uppercase tracking-[0.1em] opacity-75 truncate">{champs.droite_label}</div>
          <div className="text-[18px] font-medium truncate">{champs.droite_value}</div>
        </div>
      </div>

      {/* Code à scanner en caisse */}
      <div className="flex justify-center px-4 pt-6 pb-5">
        <div className="bg-white rounded-xl p-3">
          <QRCodeSVG value={donnees.qrValue} size={120} level="M" />
          <p className="text-[9px] text-gray-700 text-center mt-1.5">{champs.code_barre_texte}</p>
        </div>
      </div>
    </div>
  );
}
