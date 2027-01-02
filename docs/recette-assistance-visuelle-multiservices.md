# TechAssist : assistance visuelle multi-services (recette)

## Exécuter la recette sur Windows
Extraire l'artefact privé, vérifier le SHA-256 et lancer `Ouvrir-Assistance-Visuelle.cmd` (ou `tech-assist-agent.exe --visual-assistance`). Le chemin historique `--visual-microphone` préremplit la demande micro, sans action automatique. Aucun compte, mise à jour, clé, appel réseau ou demande d'élévation. Si une stratégie Windows bloque PowerShell, le lanceur indique l'échec et n'essaie pas de la contourner.

Saisissez **un besoin à la fois** :
- « Mon microphone ne marche pas » : lecture du périphérique de capture par défaut, volume/sourdine, GetMixFormat/HRESULT ; vérification humaine du test Windows.
- « Pas de son dans mes haut-parleurs » : mêmes lectures réelles sur le périphérique de sortie, sans confondre entrée et sortie.
- « Mon disque est plein » : lecture du lecteur système et espace disponible ; seuil indicatif 10 Gio / 10 %, aucune suppression.

L'interface indique la phase et les consignes. Formation : aucun changement automatique. Assistance : seules la sourdine et le niveau très faible sont proposées, avec accord explicite, relecture du même périphérique et preuve de l'état attendu. Rien n'exécute le texte de la demande. Une demande inconnue ou multiple est refusée. L'ouverture des paramètres est une demande d'ouverture, pas une preuve de correction ; la confirmation de test physique est humaine et explicitement identifiée. Le panneau reste à l'écran et défile avec la zone de travail.

La version précédente #14 v0.1.61 a été réellement lancée sur le HP du propriétaire : fenêtre avec HWND, diagnostic micro « Réseau de microphones », HRESULT 0x88890008, aucun réglage modifié, smoke EXE et capture du formulaire vérifiés. La présente variante multi-services n'a pas encore été éprouvée sur ce HP ; les essais CI lisent les périphériques effectivement disponibles sur un runner Windows, sans intervention réelle. Le capture écran sélectionnée est locale, consentie, en mémoire et non analysée.

## Contrat d'analyse d'écran futur (non connecté)
Le contrat `visualScreenContract.ts` prépare le corps compatible avec le pilote #8 de TechAssist : la future passerelle serveur peut utiliser `POST /api/admin/tablet-guide/sessions/:id/analyze` du pilote **après** intégration de sa session appairée, authentification côté serveur et consentement séparé de l'appareil. Le DTO impose identifiants UUID, JPEG <=400 000 caractères base64, aperçu/revue explicite et consentement par capture, texte <=200 caractères. L'adaptateur n'envoie rien et ne possède aucune clé. Le contrat purement local est testé ; aucun envoi n'est possible dans cette branche.

Préconditions : serveur HTTPS autorisé, propriétaire appairé via invitation éphémère (révocation possible), choix écran + aperçu/redaction, consentement d'envoi renouvelé pour chaque capture, plafond de coût et quotas, jeton d'application court (jamais clé Alibaba/compte admin dans l'agent). Une capture doit être masquée/annulée si données personnelles ou secrets. Réponse affichée comme observation/suggestion de navigation, jamais interprétée comme commande, coordonnée de clic ou action automatique. Le moteur local ne déduit aucune autorisation d'une suggestion IA. Les actions locales restent sélectionnées et validées par l'utilisateur. Pas d'auto-retry après quota, aucune image conservée, annuler les requêtes et refuser les résultats tardifs lors de révocation.

À connecter ultérieurement : passerelle de session non-admin dédiée à l'agent local (le pilote #8 est admin-only et ne doit pas être ouvert tel quel), transport sécurisé du JPEG choisi et traité, configuration Qwen côté serveur, recette simulée puis un appel réel autorisé et facturation suivie. Le mode local continue même si la passerelle n'est pas configurée.
