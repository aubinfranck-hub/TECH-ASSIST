# Contrôle tablette – pilote administrateur

Ce pilote est commun aux deux consoles. Il utilise l'application officielle
RustDesk comme contrôleur à distance (la tablette doit exécuter son client
et donner son accord au partage et aux entrées). Ce n'est pas un agent autonome
ni une intégration du protocole RustDesk dans le DOM.

## Parcours de recette réelle (un appareil propre, aucun client)
1. Sur PC, installer/configurer le client RustDesk officiel si nécessaire.
2. Sur sa propre tablette Android, installer le client officiel et l'associer à
   la même infrastructure RustDesk. Autoriser explicitement l'écran et le
   contrôle à chaque session. Ne pas activer un accès permanent.
3. Tablette de diagnostic déconnectée du véhicule et sans données client,
   ouvrir sa session admin. Indiquer l'identifiant RustDesk ; saisir tout mot
   de passe uniquement dans le client RustDesk. Accepter côté tablette.
4. Tester un clic et un défilement inoffensifs dans Paramètres. Le contrôle
   manuel s'effectue dans RustDesk, pas dans le flux vidéo de la console.
5. Dans la console, sélectionner uniquement la fenêtre RustDesk pour l'aperçu
   local (Chrome/Edge PC, pas le bureau entier ; aucun flux transmis au serveur).
6. Mode IA : prendre une image, vérifier qu'elle ne contient pas de données
   privées et confirmer la transmission à Qwen (Alibaba Cloud). Une seule demande explicite ;
   pas de capture continue ni d'accès à la machine par le modèle.
   La suggestion est textuelle. Valider ou rejeter, puis exécuter manuellement
   uniquement si approprié. Aucune automatisation de clic ni d'action véhicule.
7. Arrêter l’aperçu ET fermer la connexion dans RustDesk. Vérifier fin du flux,
   destruction de la capture côté console, aucun accès distant restant.
   
## Validation locale
Les builds et les tests de validation ont été exécutés. Le parcours Chromium
utilise un flux de tableau fictif et une IA simulée, pas une vraie tablette.
L'administrateur doit toujours vérifier la recette réelle avant mise en service.
Les implémentations ne montrent aucun écran de client et ne créent aucune
session permanente. Ne pas publier avant validation de la compatibilité
Android et de la latence à Abidjan.

Sources : [RustDesk Android](https://rustdesk.com/docs/fr/client/android/),
[partage d’écran Android](https://developer.android.com/media/grow/media-projection),
[déclaration Google Play](https://support.google.com/googleplay/android-developer/answer/10964491?hl=fr).

## Étape suivante
Client compagnon Android avec MediaProjection après consentement, WebRTC
chiffré pour l’affichage direct, validation propriétaire de chaque session
et contrôle humain des entrées. Étudier la politique Google Play et les
limitations OEM ; ne pas injecter d’actions autonomes via AccessibilityService.
Une intégration native de contrôle dans les applications n'est pas encore livrée.

## Qwen API (mode texte, sans voix)
- `TABLET_QWEN_API_KEY` : secret côté serveur uniquement, clé dédiée Model Studio. Ne pas envoyer dans un chat ni l'ajouter au JavaScript navigateur.
- `TABLET_QWEN_BASE_URL` : hôte officiel Model Studio correspondant à sa clé ; par défaut Singapour, `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`. Pour Francfort, utiliser l'hôte de l'espace de travail `https://llm-xxx.eu-central-1.maas.aliyuncs.com/compatible-mode/v1`.
- Modèle `qwen3.5-flash` ; une capture JPEG autorisée, une requête sans audio, sortie courte (256 tokens max) ; aucune relance ni basculement payant automatique. La clé doit être configurée et le quota validé avant recette réelle.
- Le pilote ne modifie pas Gemini Live ou l'assistant général. Ne pas confondre avec une IA locale : les captures approuvées sont envoyées à Alibaba Cloud, soumises à ses conditions et à sa facturation.
- [Documentation du modèle](https://www.alibabacloud.com/help/en/model-studio/qwen3-5-flash) · [Endpoints](https://www.alibabacloud.com/help/en/model-studio/base-url).

## Pilote PC/Android — recette du 5 janvier 2027
Le panneau Administration → Assistance PC / tablette crée désormais une invitation temporaire, au lieu de déduire l'accord à partir d'une case cochée par le technicien. Choisir Windows ou Android, générer le lien et l'ouvrir sur l'appareil de test appartenant à Franck. Ne pas envoyer une invitation à un tiers sans sa demande préalable. Le lien est à usage unique pour l'acceptation, expire en 5 minutes avant liaison ; la session autorisée dure au plus 20 minutes et est annulable par le propriétaire ou l'administrateur. Secret aléatoire dans le fragment d'URL, envoyé seulement dans la requête JSON ; pas de mot de passe RustDesk dans l'application. L'invitation et le consentement sont temporaires en mémoire serveur, une réinitialisation du serveur impose une nouvelle session.

**Préparation manuelle réelle** : ouvrir RustDesk officiel sur son PC Windows ou sa tablette Android ; sur Android suivre les invites Android de capture et, seulement si contrôle manuel autorisé, RustDesk Input. Aucun accès permanent, fichier, presse-papier ou automatisation en arrière-plan. Le propriétaire saisit l'identifiant affiché sur son propre appareil dans la page d'autorisation et choisit lecture seule ou contrôle humain. Autorisation distincte facultative pour les captures Qwen. L'administrateur voit la liaison, ouvre RustDesk (ou copie l'ID dans l'application officielle si le lien URI n'est pas enregistré), le propriétaire accepte la connexion native ; l'administrateur confirme cette dernière étape. TechAssist n'inspecte ni ne certifie la session RustDesk native : les réglages de permissions doivent aussi être appliqués dans RustDesk.

**Aperçu et IA** : depuis Chrome/Edge PC choisir uniquement la fenêtre RustDesk (jamais écran entier). Sur mobile/import, sélectionner une capture du seul appareil autorisé. PNG/JPEG/WebP converti localement en JPEG réduit ; prévisualisation obligatoire, accord explicite par capture, pas de contenu privé/secret/paiement. Le serveur contrôle session admin, consentement propriétaire, limite 5 analyses/15 min par admin, une requête par capture, aucune relance automatique. Le modèle propose un seul geste de navigation réversible, sortie filtrée et validée/rejetée par l'administrateur ; TechAssist n'émet aucune commande. Même après validation, seul l'humain décide et clique, si la permission native le permet. Quota Qwen : 429 explicite ; révocation/expiration : demande nouvelle bloquée et réponse tardive ignorée. L'appel déjà envoyé au prestataire ne peut pas être annulé rétroactivement ni son coût garanti récupéré.

**Fin** : test propriétaire « Retirer mon autorisation », l'administrateur voit le statut et son aperçu s'éteint, les captures et suggestions locales sont effacées. La connexion dans RustDesk doit être fermée MANUELLEMENT aux deux extrémités, et le service de partage Android arrêté. Pas de mot de passe permanent, liste d'appareils enregistrés, action à distance silencieuse ou commande automatisée. Une perte réseau suspend l'aperçu et les envois. Lien confidentiel : ne pas publier, ne pas photographier ou copier hors test.

**Recette automatisée** : `npm run build`, tests API avec PostgreSQL, Web/Agent, audit dépendances, puis `VITE_API_BASE_URL=http://127.0.0.1:4000 npm run build --workspace apps/web` et script `scripts/remote-pilot-browser.mjs` (Playwright Chromium isolé ; deux contextes desktop/mobile, vrai routeur HTTP, fenêtre Windows fictive et import Android fictif, fournisseur Qwen simulé avec l'adaptateur réel, deux analyses sans coût, validation/rejet et révocation). Les captures sont des simulations et ne contiennent ni invitation active ni appareil réel. Workflow GitHub « TECH-ASSIST pilote PC et tablette ». Aucune publication de la PR, ni connexion au poste de Franck ou d'un client durant la CI.

**Critères avant le 5 janvier** : 1) pilote Windows sur son propre PC + un second appareil autorisé ; 2) pilote Android tablette, accord natif confirmé et contrôle inoffensif des Paramètres ; 3) retrait propriétaire coupe le partage TechAssist et fermeture manuelle des deux connexions RustDesk ; 4) une capture inoffensive Qwen après clé/consentement vérifiés, mesurer délai et facture, aucun second appel automatique ; 5) décider publication après preuve. Sur l'environnement à plusieurs répliques, remplacer le store mémoire par un store temporaire partagé, chiffré et avec TTL, ou conserver UNE réplique pour ce pilote. Aucun accès réel à des machines tierces ni coût Qwen n'est validé par les tests automatisés.
