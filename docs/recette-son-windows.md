# TechAssist : diagnostic audio vérifiable (recette janvier 2027)

## Cause reproduite
Un essai PowerShell lecture seule du collecteur précédent sur un Windows réel montrait le service audio et une sortie Render active, mais indiquait volume 0 / sourdine false alors qu'une tentative Core Audio échouait avec HRESULT 0x80040154 (classe non enregistrée). L'ancien CLSID était erroné : la lecture silencieuse pouvait convertir une valeur nulle en 0/false.

Le CLSID correct **BCDE0395-E52F-467C-8E3D-C4579291692E** est repris dans [Microsoft Psi, constantes Core Audio](https://github.com/microsoft/psi/blob/master/Sources/Audio/Microsoft.Psi.Audio.Windows/ComInterop/Guids.cs). Signatures officielles [IMMDevice::Activate](https://learn.microsoft.com/windows/win32/api/mmdeviceapi/nf-mmdeviceapi-immdevice-activate), [SetMasterVolumeLevelScalar](https://learn.microsoft.com/en-us/windows/win32/api/endpointvolume/nf-endpointvolume-iaudioendpointvolume-setmastervolumelevelscalar), [GetMute](https://learn.microsoft.com/en-us/windows/win32/api/endpointvolume/nf-endpointvolume-iaudioendpointvolume-getmute). ABI HRESULT PreserveSig, pointeurs context/activation null et booléen Windows explicite.

## Vérification physique contrôlée
Le 2 janvier 2027 à 00:47 UTC, le correctif COM (CLSID et signatures) a été testé via PowerShell sur le PC Windows personnel du propriétaire avec accord. Volume initial effectivement relu **96,1160 %**, sourdine false ; modification temporaire à **50,0 %**, relecture concordante, puis restauration à **96,1 %** relue, sourdine toujours false. Le poste a retrouvé son réglage initial. Il s'agissait du code COM corrigé exécuté séparément par PowerShell, pas de l'agent TechAssist packagé, ni d'une session distante client. Le collecteur final ajoute une lecture atomique des deux valeurs sur la même sortie et une vérification post-action indépendante, couvertes par les tests.

## Garde-fous
- Volume et sourdine sont tous deux inconnus si la lecture COM échoue ou est partielle. Le marqueur audioRead=true est obligatoire : les anciennes sorties sans preuve ne créent aucune fausse mesure. Un 0 réel est toujours reconnu si confirmé.
- Un service manquant, inconnu ou en transition et un inventaire de sortie illisible ne sont jamais présentés comme sains. Pas de conclusion « pilote absent » sur lecture de registre échouée.
- Une action demande toujours l'accord humain selon le moteur existant. Tout succès doit être suivi d'une relecture : volume cible à ±3 points (graduation matérielle), sourdine false, services Running ou sortie redevenue active. Si COM échoue, lecture inconnue ou état inchangé, aucun « OK » ni action_done ; passage de main.
- L'état Windows ne prouve pas que le son est audible : la confirmation utilisateur reste requise. Aucun changement silencieux ni test physique sur un client.

## Recette
Tests HTTP/agent simulés et non-régression Windows CI avec PowerShell réel : compile les signatures COM, exécute le collecteur **en lecture seule**, et injecte une classe COM inexistante pour vérifier null/null, jamais un volume zéro fabriqué. Le workflow Agent Windows de PR fabrique/teste l'exécutable mais ne publie pas la release agent-latest. Ne pas fusionner ni déployer avant validation. Sur appareil de test, relancer d'abord la collecte exacte ; demander accord spécifique avant toute correction, relire puis demander si le son est audible.
