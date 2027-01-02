# Recette contextuelle DeepSeek isolée, port 18797

**Ne pas déployer dans le service de production.** Le projet Compose nommé techassist-context-recette crée une base et un volume PostgreSQL séparés, internes, et lie seulement 127.0.0.1:18797 au VPS. Seules /health et POST /api/app/visual/context sont montées. Aucun compte réel, inscription, paiement, email, accès distant ou tâche de fond. La garde vérifie la DB interne et un JWT aléatoire; elle refuse les clés/services non autorisés. Le budget total persistant est de **deux tentatives**, partagé entre HTTP direct et EXE, même après redémarrage. Le serveur n'accepte que la question et les libellés fictifs du scénario prévus, et l'installation fictive dédiée. Aucune donnée client ou capture d'écran transmise.

## Préparer mock (aucune consommation)
Vérifier l'artefact CI context-recette-source : archive du commit exact, sha256 et commit. Transférer dans un répertoire neuf /root/techassist-context-recette et vérifier son empreinte; ne pas copier un .env de production. Vérifier que 18797 est libre avant démarrage.

```sh
umask 077
mkdir -p /root/techassist-context-recette
cd /root/techassist-context-recette
sha256sum -c context-recette-source.tar.gz.sha256
mkdir src
tar -xzf context-recette-source.tar.gz -C src
DBPASS="$(openssl rand -hex 24)"
JWTRECETTE="$(openssl rand -hex 32)"
printf 'POSTGRES_PASSWORD=%s\n' "$DBPASS" > db.env
printf 'DATABASE_URL=postgres://context_recette:%s@context-db:5432/techassist_context_recette\nJWT_SECRET=%s\nCONTEXT_RECETTE_PROVIDER=mock\nVISUAL_AI_ENABLED=true\nVISUAL_CONTEXT_AI_ENABLED=true\nDEEPSEEK_API_KEY=mock-deepseek\nVISUAL_DEEPSEEK_MODEL=deepseek-flash\n' "$DBPASS" "$JWTRECETTE" > api.env
unset DBPASS JWTRECETTE
chmod 600 db.env api.env
export CONTEXT_RECETTE_DB_ENV=/root/techassist-context-recette/db.env
export CONTEXT_RECETTE_API_ENV=/root/techassist-context-recette/api.env
cd src
docker compose -f compose.context-recette.yml up -d --build --wait
curl -fsS http://127.0.0.1:18797/health
docker compose -f compose.context-recette.yml exec -T context-api node apps/api/dist/contextRecetteSeed.js > /root/techassist-context-recette/context.token
chmod 600 /root/techassist-context-recette/context.token
```

Health ready:true, recette:true, context:true, mode:mock, remaining:2. Le seed crée uniquement une installation et une session fictive active 45 minutes et ne réarme jamais le budget. Ne pas afficher le jeton.

**Choisir le parcours** : pour conserver les deux tentatives aux appels payants autorisés, laisser le mock au seul health sur le VPS. Les deux requêtes mock sont déjà validées dans CI Docker. Si le propriétaire veut une recette HTTP mock complète (sans coût), ces commandes consomment les deux réservations de la recette : node scripts/context-recette-smoke.mjs --confirm-mock step1 /root/techassist-context-recette/context.token puis step2. Le troisième appel est refusé. Ne jamais effacer un volume pour réarmer automatiquement.

## Activer deux requêtes réelles seulement après autorisation explicite
Confirmer health remaining:2 et décision utilisateur pour ces deux demandes fictives. Sans autorisation, rester mock/off. Le fichier clé DeepSeek doit déjà exister root-only; renseigner son chemin, pas sa valeur. Ne pas activer set -x. L'ancienne clé mock est remplacée; le JWT et la DB restent inchangés.

```sh
cd /root/techassist-context-recette
umask 077
sed -i 's/^CONTEXT_RECETTE_PROVIDER=mock$/CONTEXT_RECETTE_PROVIDER=deepseek/; /^DEEPSEEK_API_KEY=/d; /^CONTEXT_RECETTE_PAID_APPROVED=/d' api.env
printf 'CONTEXT_RECETTE_PAID_APPROVED=YES_TWO_SYNTHETIC_REQUESTS\nDEEPSEEK_API_KEY=%s\n' "$(cat /CHEMIN/ROOT-ONLY/DEEPSEEK)" >> api.env
chmod 600 api.env
cd src
docker compose -f compose.context-recette.yml up -d --force-recreate --wait context-api
curl -fsS http://127.0.0.1:18797/health
```
Health mode:deepseek, mock:false, remaining:2. Le serveur emploie uniquement deepseek-flash. Aucun retry si résultat incertain.

**A.** Deux HTTP synthétiques côté VPS (consomme le budget complet) :
```sh
node scripts/context-recette-smoke.mjs --confirm-synthetic-paid step1 /root/techassist-context-recette/context.token
node scripts/context-recette-smoke.mjs --confirm-synthetic-paid step2 /root/techassist-context-recette/context.token
```
Ne faire step2 que si step1 renvoie un ID confirmé. Aucune relance après réponse incertaine.

**OU B.** Recette native HP avec les deux appels (ne pas faire A avant). Installer uniquement le ZIP privé de recette et vérifier SHA. Sur HP, transfert sécurisé du token dédié et tunnel SSH strict, pas de token production :
```powershell
New-Item -ItemType Directory -Force "$env:APPDATA\TechAssist" | Out-Null
scp -o StrictHostKeyChecking=yes root@62.171.184.248:/root/techassist-context-recette/context.token "$env:APPDATA\TechAssist\context-recette.token"
ssh -o StrictHostKeyChecking=yes -N -L 127.0.0.1:18797:127.0.0.1:18797 root@62.171.184.248
```
Dans une autre fenêtre PowerShell, cwd dossier de recette propre, lancer la **fixture uniquement** : 
```powershell
.\tech-assist-agent-console.exe --visual-context-recette-fixture --confirm-context-paid
```
Pour une recette mock native, choisir --confirm-context-mock à la place, health doit être mock et remaining:2. Le mode ne lit jamais le compte normal; adresse unique locale 18797 via tunnel. Le flag payé signifie autorisation explicite de **deux métadonnées fictives**, sans écran réel. La fixture WPF propriétaire est reconnue par PID et titre exact et ne transmet que les trois commandes préétablies, question fixe et ID opaques; le serveur les vérifie. DeepSeek doit désigner la cible attendue, sinon échec fermé sans nouvelle tentative. Le repère est affiché, l'action bénigne sur la fixture seule est autorisée par la commande explicite, l'état est relu, la seconde demande peut alors partir. Échap arrête. Résultats : VISUAL_CONTEXT_RECETTE_MODE=deepseek, VISUAL_CONTEXT_RECETTE_TWO_STEPS_OK, VISUAL_CONTEXT_RECETTE_OK et trois PNG client-only (step1, step2, result) dans cwd. Si le moteur ne confirme pas la cible, pas de clic, pas de réessai automatique. Windows CI emploie un stub HTTP loopback (aucun fournisseur), Docker CI emploie la vraie API et PG avec fournisseur mock.

## Couper sans réarmer
Après le résultat ou l'arrêt, conserver le volume et éteindre l'accès fournisseur :
```sh
cd /root/techassist-context-recette
sed -i 's/^CONTEXT_RECETTE_PROVIDER=deepseek$/CONTEXT_RECETTE_PROVIDER=off/;s/^CONTEXT_RECETTE_PROVIDER=mock$/CONTEXT_RECETTE_PROVIDER=off/;s/^VISUAL_CONTEXT_AI_ENABLED=true$/VISUAL_CONTEXT_AI_ENABLED=false/;/^DEEPSEEK_API_KEY=/d;/^CONTEXT_RECETTE_PAID_APPROVED=/d' api.env
cd src
docker compose -f compose.context-recette.yml up -d --force-recreate --wait context-api
curl -fsS http://127.0.0.1:18797/health
```
Health mode:off, budget restant inchangé. Fermer tunnel, supprimer uniquement le fichier context-recette.token sur HP, laisser intact compte normal. Après vérification, docker compose -f compose.context-recette.yml down arrête seulement la recette et conserve le volume d'audit; ne pas utiliser down -v sur VPS sans demande explicite de suppression. Aucune suppression ou réactivation automatique. Le CI seul détruit son volume fictif.
