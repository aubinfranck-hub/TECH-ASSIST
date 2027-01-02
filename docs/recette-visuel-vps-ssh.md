# Recette VPS TechAssist isolée (SSH uniquement)
## Garanties
Projet Docker Compose `techassist-visual-recette`, base PostgreSQL neuve `techassist_visual_recette`, volume propre, aucun port DB publié, API liée exclusivement à `127.0.0.1:18796` sur le VPS. Le serveur dédié ne monte que /health et /api/app/visual/analyze. Aucune route de compte, paiement, mail, accès distant, technicien ni tâche de fond. Garde vérifiant host interne visual-db, base dédiée, JWT fort, mode production/recette ; aucune migration si garde échoue. Une installation et assistance fictives, budget DB maximum deux tentatives **au total tant que le volume existe** (même après redémarrage). Une demande auto avec deux moteurs configurés réserve les deux : faire un choix mono-moteur pour chaque test indépendant. Le budget ne se réarme pas automatiquement. Aucun compte, session, token ou secret de prod utilisable. Aucun appel réel par les jobs CI.

## Installation sur le VPS par le propriétaire
1. Récupérer l'artefact source du commit exact (CI `visual-recette-source`); transférer ZIP/tar.gz et fichier sha256 via SSH/Library autorisés. Vérifier `sha256sum -c visual-recette-source.tar.gz.sha256`. Extraire dans un répertoire **neuf** (/root/techassist-visual-recette/src), pas dans le dossier du service prod. Confirmer Docker Compose disponible et port 18796 libre.
2. En shell root (ne pas activer set -x), préparer répertoire et fichiers à droits 600, sans mettre les secrets dans le dépôt ni dans une commande d'historique. Exemple, avec les clés déjà accessibles au propriétaire sous forme de fichiers root-only :

```sh
umask 077
mkdir -p /root/techassist-visual-recette
cd /root/techassist-visual-recette
# après transfert/vérification du tar.gz :
mkdir src
tar -xzf visual-recette-source.tar.gz -C src
DBPASS="$(openssl rand -hex 24)"
JWTRECETTE="$(openssl rand -hex 32)"
printf 'POSTGRES_PASSWORD=%s\n' "$DBPASS" > db.env
printf 'DATABASE_URL=postgres://visual_recette:%s@visual-db:5432/techassist_visual_recette\nJWT_SECRET=%s\nVISUAL_GEMINI_MODEL=gemini-helium\nVISUAL_DEEPSEEK_MODEL=deepseek-flash\n' "$DBPASS" "$JWTRECETTE" > api.env
unset DBPASS JWTRECETTE
# Écrire les clés autorisées sans les afficher : renseigner les deux CHEMINS, pas leurs valeurs.
# Si Gemini est accessible seulement en ENV d'un conteneur connu, l'administrateur transfère sa valeur
# via redirection root-only, sans log ni commande affichant la clé. Ne pas copier le .env de prod.
printf 'GEMINI_API_KEY=%s\n' "$(cat /CHEMIN/ROOT-ONLY/GEMINI)" >> api.env
printf 'DEEPSEEK_API_KEY=%s\n' "$(cat /CHEMIN/ROOT-ONLY/DEEPSEEK)" >> api.env
chmod 600 db.env api.env
export VISUAL_RECETTE_DB_ENV=/root/techassist-visual-recette/db.env
export VISUAL_RECETTE_API_ENV=/root/techassist-visual-recette/api.env
cd src
docker compose -f compose.visual-recette.yml up -d --build --wait
curl -fsS http://127.0.0.1:18796/health
docker compose -f compose.visual-recette.yml exec -T visual-api node apps/api/dist/visualRecetteSeed.js > /root/techassist-visual-recette/recipe.token
chmod 600 /root/techassist-visual-recette/recipe.token
```
Health doit afficher ready:true, recette:true, mock:false. Ne jamais afficher recipe.token. La seed ne crée qu'une session active fictive de 45 min et n'efface pas de données/budget. Les clés fournisseurs ne sont pas mises dans le conteneur PG.

## Vrai test E2E API (payant, une demande explicitement autorisée, image rouge synthétique)
```sh
# choisir un moteur à chaque appel. Pour préserver un appel pour HP, n'en faire qu'un ici.
node scripts/visual-recette-smoke.mjs --confirm-synthetic-paid gemini /root/techassist-visual-recette/recipe.token
# OPTIONNEL deuxième et dernière tentative, après décision explicite :
node scripts/visual-recette-smoke.mjs --confirm-synthetic-paid deepseek /root/techassist-visual-recette/recipe.token
```
Le script génère un JPEG rouge 32×32, vérifie mode recette non mock, envoie uniquement cette image et une demande synthétique avec consentement, et affiche code HTTP, moteur, modèle et observations sans token. Ne pas relancer si réponse incertaine ou erreur : le budget persistant réserve avant appel. Le résultat attendu est HTTP 200 avec couleur rouge, fournisseur et modèle correspondants, sans action. Vérifier aussi que /api/app/register et toute route paiement ou contrôle renvoient 404.

## Optionnel : EXE Windows via tunnel SSH
Sur HP, installer **uniquement l'artefact recette de cette branche**, pas la release publique. Transférer recipe.token via SSH strict, sans copier/token prod ni coller dans le chat, vers `%APPDATA%\TechAssist\recette-visuelle.token` (fichier dédié, accès limité à l'utilisateur). Vérifier empreintes. Exemple dans une session PowerShell du propriétaire, hôte déjà connu :
```powershell
New-Item -ItemType Directory -Force "$env:APPDATA\TechAssist" | Out-Null
scp -o StrictHostKeyChecking=yes root@62.171.184.248:/root/techassist-visual-recette/recipe.token "$env:APPDATA\TechAssist\recette-visuelle.token"
ssh -o StrictHostKeyChecking=yes -N -L 127.0.0.1:18796:127.0.0.1:18796 root@62.171.184.248
```
Conserver le tunnel ouvert, autre fenêtre : double-clic `Ouvrir-Recette-Visuelle.cmd` ou `tech-assist-agent.exe --visual-recette`. Bandeau RECETTE ISOLÉE, unique adresse possible http://127.0.0.1:18796 transportée par SSH. Aucun token production lu en mode recette. La demande locale reste gratuite. Pour l'appel restant autorisé, choisissez un écran sans donnée sensible (p. ex. fenêtre Paint avec rectangle rouge), prévisualisez le JPEG, choisissez un fournisseur seul, autorisez explicitement. Résultat écrit sans action. Pas de test sur écran personnel ou client. L'option `--visual-smoke --visual-mock-screen` réservée recette CI n'utilise jamais les fournisseurs. Si le tunnel ou token absent, échec honnête et mode local intact.

## Arrêt et nettoyage
Fermer le panneau/tunnel, supprimer le fichier recette Windows uniquement (ne pas toucher compte.json). Sur VPS : depuis src avec mêmes variables env, `docker compose -f compose.visual-recette.yml down -v` supprime uniquement le projet et son volume dédiés ; jamais `docker system prune`. Supprimer **seulement** /root/techassist-visual-recette/{api.env,db.env,recipe.token} après validation. Les fichiers source et preuves peuvent être conservés. Ne pas relancer/cocher le budget en changeant de volume sans nouveau consentement.
