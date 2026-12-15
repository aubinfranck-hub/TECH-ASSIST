# Tech Assist Windows · voix et captures locales

Profil expérimental à activer sur le poste et sur une API de test dédiée. Le mode historique reste disponible. Aucun abonnement ChatGPT requis. DeepSeek facture les demandes de texte selon le compte API.

## Préparation

Depuis la racine, avec Node 22 et les dépendances du dépôt installées, exécuter ces commandes.

```powershell
npm run build --workspace apps/api
npm run build --workspace apps/agent
node --test scripts/local-mode.test.mjs
```

Installer les distributions complètes avec leurs DLL dans un dossier protégé en écriture, par défaut C:\Program Files\TechAssist\Media. Les modèles et exécutables tiers restent à installer séparément. Vérifier les licences des voix et logiciels avant distribution.

| Sous-dossier | Composants |
| --- | --- |
| whisper | [whisper-cli.exe](https://github.com/ggml-org/whisper.cpp/releases) et [ggml-base.bin multilingue](https://huggingface.co/ggerganov/whisper.cpp/tree/main) |
| piper | [piper.exe](https://github.com/rhasspy/piper/releases) compatible --output_file et [fr_FR-siwis-medium.onnx et son fichier .onnx.json](https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR/siwis/medium) |
| tesseract | [tesseract.exe](https://tesseract-ocr.github.io/tessdoc/Installation.html) avec tessdata/fra.traineddata |

```powershell
.\scripts\techassist-local.ps1 -CheckOnly
.\scripts\techassist-local.ps1
```

Le lanceur démarre sans connexion au chat par défaut. Utiliser une session Windows standard. Ne jamais placer de clé IA sur le poste. En cas de changement de compte Windows ou élévation, les chemins locaux peuvent devoir être reconfigurés.

## Test connecté

Configurer PostgreSQL et les migrations selon le README. Dans le fichier apps/api/.env du serveur de test, activer TECHASSIST_LOCAL=1 et DEEPSEEK_MODEL=deepseek-flash. Fournir DEEPSEEK_API_KEY dans les secrets du serveur. Laisser les clés Gemini, Google TTS et Anthropic absentes. Redémarrer l’API. Ce profil limite le chat et l’apprentissage de cette instance à DeepSeek, y compris pour les autres clients. Les anciens clients qui transmettent des images ne recevront pas d’analyse visuelle. Les autres services du dépôt gardent leurs propres réglages.

```powershell
.\scripts\techassist-local.ps1 -Api http://localhost:4000
```

Le micro enregistre au maximum 20 secondes. Cliquer à nouveau pour arrêter. Vérifier le brouillon avant envoi. Lire une capture contenant un code erreur fictif et corriger le texte affiché. Le bouton de lecture utilise Piper puis, si nécessaire, une voix française déclarée locale. Sans moteur disponible, continuer par écrit. Les fichiers temporaires sont supprimés en fin de traitement. Les messages envoyés restent soumis au journal de session et les rapports techniques restent actifs.

Pour expérimenter la vision à la place de Tesseract, définir TA_VISION vers llama-mtmd-cli.exe, TA_VISION_MODEL et TA_MMPROJ vers les deux fichiers GGUF compatibles du modèle et du projecteur. Utiliser des chemins absolus. Désactiver TA_VISION pour revenir à l’OCR. Vérifier la mémoire et la latence du PC avant adoption.

## Recette

- Vérifier dans le navigateur que les requêtes de dictée, d’extraction et de synthèse visent uniquement 127.0.0.1. Refuser le micro doit laisser la saisie disponible.
- Tester l’absence de Piper et de Whisper. Aucune redirection automatique des médias vers le cloud.
- Vérifier une question déjà mémorisée, puis une question nouvelle. Historique limité à quatre messages de 500 caractères. Plafond de 650 tokens de réponse hors formation.
- Les opérations Windows restent limitées au catalogue existant et aux autorisations de session. Le texte reconnu ne déclenche aucune action avant soumission. Le partage RustDesk avec un technicien est une fonction distincte.
- Pour revenir au profil précédent, relancer normalement l’agent et retirer TECHASSIST_LOCAL de l’API de test puis la redémarrer.
