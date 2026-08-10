import { useEffect, useState, useCallback } from 'react';
import Head from 'next/head';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ChampTexte } from '@/components/ui/ChampNombre';
import { Input } from '@/components/ui/Input';
import { PageSpinner } from '@/components/ui/Spinner';
import { commercantApi, carteTypeApi } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/ui/Toast';
import { CardEditor, CardDesign, DEFAULT_CARD_DESIGN, CardProgramData, DEFAULT_CARD_DATA } from '@/components/CardEditor';
import { PremiumCardPreview } from '@/components/PremiumCardPreview';
import { uploadCardImage } from '@/lib/cardUpload';
import { Store, Save, Sparkles, Gift } from 'lucide-react';
import { LoyaltyTypeGrid, LoyaltyTypeConfigFields, ChangeTypeConfirmModal, scanHint, typeLabel } from '@/components/LoyaltyTypeSelector';
import { useAutoSave, SaveIndicator } from '@/hooks/useAutoSave';

export default function ParametresPage() {
  const { commercant, refreshUser } = useAuth();
  const { show: toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [activeTab, setActiveTab] = useState<'commerce' | 'design'>('commerce');

  // Commerce fields
  const [nomEnseigne, setNomEnseigne] = useState('');
  const [telephone, setTelephone] = useState('');
  const [adresse, setAdresse] = useState('');
  const [ville, setVille] = useState('');
  const [codePostal, setCodePostal] = useState('');
  const [email, setEmail] = useState('');

  // Programme de fidélité (modifiable à tout moment)
  const [carteType, setCarteType] = useState<string>('tampons');
  const [typeConfig, setTypeConfig] = useState<Record<string, any>>({});
  const [pendingType, setPendingType] = useState<string | null>(null);
  const [changingType, setChangingType] = useState(false);
  const setCfg = (key: string, value: any) => setTypeConfig(prev => ({ ...prev, [key]: value }));

  // Premium card design
  const [cardDesign, setCardDesign] = useState<CardDesign>(DEFAULT_CARD_DESIGN);
  const [cardData, setCardData] = useState<CardProgramData>({
    ...DEFAULT_CARD_DATA,
    commercantNom: commercant?.nom_enseigne || DEFAULT_CARD_DATA.commercantNom,
    programmeNom: commercant?.carte_programme_nom || DEFAULT_CARD_DATA.programmeNom,
    recompense: commercant?.carte_recompense_description || DEFAULT_CARD_DATA.recompense,
    tamponsPalier: commercant?.points_recompense || DEFAULT_CARD_DATA.tamponsPalier,
  });

  useEffect(() => {
    if (commercant) {
      setNomEnseigne(commercant.nom_enseigne || '');
      setTelephone(commercant.telephone || '');
      setAdresse(commercant.adresse || '');
      setVille(commercant.ville || '');
      setCodePostal(commercant.code_postal || '');
      setEmail(commercant.email || '');

      // Design enregistré
      if ((commercant as any).card_design) {
        try {
          const parsed = JSON.parse((commercant as any).card_design);
          const design = { ...DEFAULT_CARD_DESIGN, ...parsed };
          // Reprise des comptes créés avant l'existence du champ « couleur de
          // la carte » : leur couleur enregistrée était en fait l'overlay de
          // l'aperçu, noir par défaut. Un fond noir n'a jamais été un choix du
          // commerçant, on repart donc de la couleur proposée d'office.
          if (!parsed.couleur_carte) {
            const enregistree = (commercant as any).carte_couleur_primaire;
            design.couleur_carte = (enregistree && enregistree.toLowerCase() !== '#000000')
              ? enregistree
              : DEFAULT_CARD_DESIGN.couleur_carte;
          }
          setCardDesign(design);
        } catch {
          // Design illisible : on garde les valeurs par défaut
        }
      }

      // Programme de fidélité enregistré
      setCarteType((commercant as any).carte_type || 'tampons');
      setTypeConfig((commercant as any).carte_type_config || {});

      // Sync card data from commercant
      setCardData({
        commercantNom: commercant.nom_enseigne || DEFAULT_CARD_DATA.commercantNom,
        programmeNom: commercant.carte_programme_nom || DEFAULT_CARD_DATA.programmeNom,
        clientNom: DEFAULT_CARD_DATA.clientNom,
        tamponsActuels: DEFAULT_CARD_DATA.tamponsActuels,
        tamponsPalier: commercant.points_recompense || DEFAULT_CARD_DATA.tamponsPalier,
        recompense: commercant.carte_recompense_description || DEFAULT_CARD_DATA.recompense,
      });

      setLoading(false);
    }
  }, [commercant]);

  const handleAutoSaveCommerce = async () => {
    await commercantApi.update({
      nom_enseigne: nomEnseigne,
      telephone,
      adresse,
      ville,
      code_postal: codePostal,
    });
    await refreshUser();
  };

  const handleImageUpload = useCallback(async (file: File, type: 'background' | 'logo') => {
    setIsUploading(true);
    try {
      const url = await uploadCardImage(file, type, commercant?.id);
      toast('Image uploadée', 'success');
      return url;
    } catch (err: any) {
      toast(err.message || 'Erreur upload', 'error');
      throw err;
    } finally {
      setIsUploading(false);
    }
  }, [commercant?.id, toast]);

  const handleSaveCommerce = async () => {
    try {
      await commercantApi.update({
        nom_enseigne: nomEnseigne,
        telephone,
        adresse,
        ville,
        code_postal: codePostal,
      });
      await refreshUser();
      toast('Informations enregistrées');
    } catch (e: any) { toast(e?.message || 'Erreur', 'error'); }
  };

  // Changer de type = remise à zéro des compteurs : passe par une confirmation
  const handleSelectType = (t: string) => {
    if (t === carteType) return;
    setPendingType(t);
  };

  const handleConfirmChangeType = async () => {
    if (!pendingType) return;
    setChangingType(true);
    try {
      const res = await carteTypeApi.change(pendingType, typeConfig);
      setCarteType(pendingType);
      setPendingType(null);
      await refreshUser();
      toast(
        res.cartes_reinitialisees > 0
          ? `Programme changé — ${res.cartes_reinitialisees} carte(s) remise(s) à zéro.`
          : 'Programme de fidélité mis à jour.',
        'success'
      );
    } catch (e: any) {
      toast(e?.message || 'Erreur lors du changement de programme', 'error');
    } finally {
      setChangingType(false);
    }
  };

  // La config du type s'enregistre seule (sans remise à zéro)
  const handleAutoSaveTypeConfig = async () => {
    await commercantApi.update({ carte_type_config: typeConfig } as any);
    await refreshUser();
  };

  const handleSaveDesign = async () => {
    try {
      await commercantApi.update({
        card_design: JSON.stringify(cardDesign),
        carte_logo_url: cardDesign.logo_url || undefined,
        carte_couleur_primaire: cardDesign.couleur_carte,
        carte_couleur_secondaire: cardDesign.couleur_carte,
        carte_background_image_url: cardDesign.background_image_url || '',
        carte_text_color: cardDesign.text_color,
        carte_text_color_auto: cardDesign.text_color_auto,
        carte_programme_nom: cardData.programmeNom,
        carte_recompense_description: cardData.recompense,
        points_recompense: cardData.tamponsPalier,
        nom_enseigne: cardData.commercantNom,
      });
      await refreshUser();
      toast('Design enregistré avec succès');
    } catch (e: any) { toast(e?.message || 'Erreur', 'error'); }
  };

  const handleAutoSaveDesign = async () => {
    await commercantApi.update({
      card_design: JSON.stringify(cardDesign),
      carte_logo_url: cardDesign.logo_url || undefined,
      // Sans ces trois lignes, modifier son design depuis les Paramètres ne
      // changeait rien à la carte du client : seul le JSON card_design était
      // enregistré, et ni Apple ni Google ne le lisent.
      carte_couleur_primaire: cardDesign.couleur_carte,
      carte_couleur_secondaire: cardDesign.couleur_carte,
      carte_background_image_url: cardDesign.background_image_url || '',
      carte_text_color: cardDesign.text_color,
      carte_text_color_auto: cardDesign.text_color_auto,
      carte_programme_nom: cardData.programmeNom,
      carte_recompense_description: cardData.recompense,
      points_recompense: cardData.tamponsPalier,
      nom_enseigne: cardData.commercantNom,
    });
    await refreshUser();
  };

  const { status: saveStatusCommerce } = useAutoSave({
    data: { nomEnseigne, telephone, adresse, ville, codePostal },
    onSave: handleAutoSaveCommerce,
    debounceMs: 800,
  });

  const { status: saveStatusTypeConfig } = useAutoSave({
    data: { typeConfig },
    onSave: handleAutoSaveTypeConfig,
    debounceMs: 900,
  });

  const { status: saveStatusDesign } = useAutoSave({
    data: { cardDesign, cardData },
    onSave: handleAutoSaveDesign,
    debounceMs: 800,
  });

  if (loading) return <DashboardLayout><PageSpinner /></DashboardLayout>;

  return (
    <DashboardLayout>
      <Head><title>Paramètres — Stamply</title></Head>

      <div className="page-header">
        <h1 className="page-title">Paramètres</h1>
        <p className="page-subtitle">Gérez vos informations et personnalisez votre carte</p>
      </div>

      <div className="flex gap-2 mb-6 flex-wrap">
        {([
          { id: 'commerce', label: 'Mon commerce', icon: Store },
          { id: 'design', label: 'Design premium', icon: Sparkles },
        ] as const).map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeTab === tab.id ? 'bg-indigo-50 text-indigo-700' : 'text-gray-500 hover:text-gray-700'
            }`}>
            <tab.icon className="h-4 w-4" /> {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'commerce' && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <Store className="h-4 w-4 text-gray-500" />
              <CardTitle>Informations du commerce</CardTitle>
            </div>
          </CardHeader>
          <CardBody>
            <div className="space-y-4">
              <ChampTexte
                  label="Nom de l'enseigne"
                  value={nomEnseigne}
                  onChange={setNomEnseigne}
                  obligatoire
                  messageVide="Veuillez renseigner une valeur."
                />
              <div className="grid grid-cols-2 gap-4">
                <ChampTexte
                  label="Téléphone"
                  value={telephone}
                  onChange={setTelephone}
                  obligatoire
                  messageVide="Veuillez renseigner une valeur."
                />
                <Input label="Email" value={email} disabled />
              </div>
              <ChampTexte
                  label="Adresse"
                  value={adresse}
                  onChange={setAdresse}
                  obligatoire
                  messageVide="Veuillez renseigner une valeur."
                />
              <div className="grid grid-cols-2 gap-4">
                <ChampTexte
                  label="Ville"
                  value={ville}
                  onChange={setVille}
                  obligatoire
                  messageVide="Veuillez renseigner une valeur."
                />
                <ChampTexte
                  label="Code postal"
                  value={codePostal}
                  onChange={setCodePostal}
                  obligatoire
                  messageVide="Veuillez renseigner une valeur."
                />
              </div>
              <div className="pt-4 border-t border-gray-100">
                <label className="label">Logo du commerce</label>
                <p className="text-xs text-gray-500 mb-3">
                  Utilisé sur la carte de fidélité et dans les notifications envoyées à vos clients.
                  Format carré recommandé (PNG ou JPG, 512×512 px).
                </p>
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 rounded-xl border border-gray-200 bg-gray-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                    {cardDesign.logo_url ? (
                      <img src={cardDesign.logo_url} alt="Logo" className="h-full w-full object-cover" />
                    ) : (
                      <Store className="h-6 w-6 text-gray-300" />
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="btn-secondary cursor-pointer text-sm">
                      {isUploading ? 'Envoi…' : cardDesign.logo_url ? 'Changer le logo' : 'Ajouter un logo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={isUploading}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const url = await handleImageUpload(file, 'logo');
                            const design = { ...cardDesign, logo_url: url };
                            setCardDesign(design);
                            await commercantApi.update({
                              carte_logo_url: url,
                              card_design: JSON.stringify(design),
                            });
                            await refreshUser();
                            toast('Logo enregistré');
                          } catch { /* toast déjà affiché */ }
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {cardDesign.logo_url && (
                      <Button
                        variant="secondary"
                        onClick={async () => {
                          const design = { ...cardDesign, logo_url: '' };
                          setCardDesign(design);
                          await commercantApi.update({ carte_logo_url: '', card_design: JSON.stringify(design) });
                          await refreshUser();
                          toast('Logo retiré');
                        }}
                      >
                        Retirer
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center">
                <SaveIndicator status={saveStatusCommerce} />
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === 'design' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <Gift className="h-4 w-4 text-indigo-500" />
                <div>
                  <CardTitle>Programme de fidélité</CardTitle>
                  <p className="text-sm text-gray-500 mt-0.5">
                    Programme actuel : <strong>{typeLabel(carteType)}</strong>. Le design de la carte et le
                    scan en caisse s'adaptent automatiquement.
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardBody>
              <div className="space-y-4">
                <LoyaltyTypeGrid type={carteType} onSelectType={handleSelectType} disabled={changingType} />

                <div className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2 text-xs text-gray-600">
                  {scanHint(carteType)}
                </div>

                <div className="pt-2 border-t border-gray-100">
                  <p className="text-sm font-medium text-gray-900 mb-3">Réglages du programme</p>
                  <LoyaltyTypeConfigFields type={carteType} config={typeConfig} setCfg={setCfg} />
                </div>

                <div className="flex items-center justify-end">
                  <SaveIndicator status={saveStatusTypeConfig} />
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-indigo-500" />
                <div>
                  <CardTitle>Éditeur de carte premium</CardTitle>
                  <p className="text-sm text-gray-500 mt-0.5">
                    Personnalisez les images, polices et couleurs de votre carte de fidélité.
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardBody>
              <CardEditor
                design={cardDesign}
                onChange={setCardDesign}
                cardData={{ ...cardData, carteType, typeConfig } as any}
                onCardDataChange={(d: any) => {
                  // Les libellés de la carte vivent dans la config du programme
                  if (d.typeConfig) setTypeConfig(d.typeConfig);
                  setCardData(d);
                }}
                onImageUpload={handleImageUpload}
                isUploading={isUploading}
              />
            </CardBody>
          </Card>

          <div className="flex justify-end">
            <div className="flex items-center">
              <SaveIndicator status={saveStatusDesign} />
            </div>
          </div>
        </div>
      )}

      {pendingType && (
        <ChangeTypeConfirmModal
          fromType={carteType}
          toType={pendingType}
          loading={changingType}
          onCancel={() => setPendingType(null)}
          onConfirm={handleConfirmChangeType}
        />
      )}
    </DashboardLayout>
  );
}
