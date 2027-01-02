# Recette Excel réelle isolée, port 18798

**Jamais en production.** Nouvelle DB/volume `techassist-excel-recette`, distincte de 18797. Deux réservations maximales dans l'unique session (45 min), durable, sans réarmement. Aucun nouvel appel au fournisseur si timeout. Aucun paiement, mail, inscription, capture ni autre route. Le seul POST accepté contient exactement la demande « Filtrer la colonne A sur « Sérum » », deux colonnes A/B opaques, une sélection et le consentement. Le fichier local ne part jamais au serveur. La clé dédiée ne sort du VPS. Ne pas effectuer les tests HTTP mock sur le volume réel (ils consomment les 2 réservations).

## VPS (off par défaut)

```sh
umask 077
mkdir -p /root/techassist-excel-recette
cd /root/techassist-excel-recette
sha256sum -c excel-recette-source.tar.gz.sha256
mkdir src
tar -xzf excel-recette-source.tar.gz -C src
dbpass="$(openssl rand -hex 24)"
jwt="$(openssl rand -hex 32)"
printf 'POSTGRES_PASSWORD=%s\n' "$dbpass" > db.env
printf 'DATABASE_URL=postgres://excel_recette:%s@excel-db:5432/techassist_excel_recette\nJWT_SECRET=%s\nEXCEL_RECETTE_PROVIDER=off\nVISUAL_AI_ENABLED=false\nVISUAL_CONTEXT_AI_ENABLED=false\nVISUAL_CONTEXT_PILOT_ENABLED=false\nVISUAL_EXCEL_FILTER_PILOT_ENABLED=false\nVISUAL_CONTEXT_PILOT_INSTALL_IDS=00000000-0000-4000-8000-000000018798\nVISUAL_CONTEXT_PILOT_SESSION_MAX=2\nVISUAL_CONTEXT_PILOT_DAILY_MAX=2\nVISUAL_DEEPSEEK_MODEL=deepseek-flash\n' "$dbpass" "$jwt" > api.env
unset dbpass jwt
export EXCEL_RECETTE_DB_ENV=/root/techassist-excel-recette/db.env
export EXCEL_RECETTE_API_ENV=/root/techassist-excel-recette/api.env
cd src
docker compose -f compose.excel-recette.yml up -d --build --wait
curl -fsS http://127.0.0.1:18798/health
```

Health off, remaining:2. Après accord réel spécifique (max deux métadonnées), activer seulement cette recette, sans recharge. Ne pas activer set -x. Vérifier port libre et empreintes source/EXE.

```sh
cd /root/techassist-excel-recette
sed -i 's/^EXCEL_RECETTE_PROVIDER=off$/EXCEL_RECETTE_PROVIDER=deepseek/;s/^VISUAL_CONTEXT_AI_ENABLED=false$/VISUAL_CONTEXT_AI_ENABLED=true/;s/^VISUAL_CONTEXT_PILOT_ENABLED=false$/VISUAL_CONTEXT_PILOT_ENABLED=true/;s/^VISUAL_EXCEL_FILTER_PILOT_ENABLED=false$/VISUAL_EXCEL_FILTER_PILOT_ENABLED=true/' api.env
printf 'EXCEL_RECETTE_PAID_APPROVED=YES_TWO_EXCEL_METADATA_REQUESTS\nVISUAL_CONTEXT_DEEPSEEK_API_KEY=%s\n' "$(cat /root/.config/techassist/deepseek-api-key)" >> api.env
chmod 600 api.env
cd src
docker compose -f compose.excel-recette.yml up -d --force-recreate --wait excel-api
curl -fsS http://127.0.0.1:18798/health
umask 077
docker compose -f compose.excel-recette.yml exec -T excel-api node apps/api/dist/excelRecetteSeed.js > /root/techassist-excel-recette/excel.token
```

Le jeton est limité à 45 minutes; session unique. Aucun test HTTP direct payé avant l'EXE. Ouvrir le tunnel SSH vérifié avec hôte strict, puis transférer seulement le jeton distinct.

```powershell
New-Item -ItemType Directory -Force "$env:APPDATA\TechAssist" | Out-Null
scp -o StrictHostKeyChecking=yes root@62.171.184.248:/root/techassist-excel-recette/excel.token "$env:APPDATA\TechAssist\excel-recette.token"
ssh -o StrictHostKeyChecking=yes -N -L 127.0.0.1:18798:127.0.0.1:18798 root@62.171.184.248
```

Dans un autre PowerShell, depuis dossier du ZIP exact vérifié :
```powershell
& '.\tech-assist-agent-console.exe' --visual-excel-filter-recette --confirm-excel-paid --excel-file 'C:\Users\HP\Downloads\TechAssist-Excel-catalogue.csv'
```

Les fenêtres TechAssist demandent accord : ouverture du **seul CSV choisi**, puis envoi des métadonnées exactes, puis application du filtre. Une nouvelle instance Excel doit être créée; aucun classeur existant n'est inspecté ni modifié. Le CSV est contrôlé localement (rectangulaire, absence de formules injectables), ouvert par Excel en lecture seule, plage UsedRange vérifiée contre géométrie. Le serveur n'accepte que A/B et la consigne ci-dessus. L'action reste limitée à AutoFilter. Le client voit le résultat réel, log `EXCEL_OPEN_READONLY_VERIFIED`, `EXCEL_FILTER_VERIFIED before=12 after=3`. La restauration est facultative et vérifiée `EXCEL_FILTER_UNDO_VERIFIED restored=12`. Aucun enregistrement. Ne pas relancer après incertitude sans vérifier état et quota. COM Office sur runner non testé; CI test kernel et route HTTP avec mock uniquement.

**Alternative locale sans API**, identique ouverture contrôlée et filtre sans fournisseur :
```powershell
& '.\tech-assist-agent-console.exe' --visual-excel-filter-local --excel-filter-request 'Filtrer la colonne A sur « Sérum »' --excel-file 'C:\Users\HP\Downloads\TechAssist-Excel-catalogue.csv'
```

XLSX automatisé non activé dans cette recette : vérification supplémentaire des connexions, macros et liens requise. CSV seulement.
[Microsoft Workbooks.Open](https://learn.microsoft.com/en-us/office/vba/api/Excel.Workbooks.Open), [AutomationSecurity](https://learn.microsoft.com/en-us/office/vba/api/excel.application.automationsecurity), [Range.AutoFilter](https://learn.microsoft.com/en-us/office/vba/api/excel.range.autofilter).

## Désactivation, budget préservé
```sh
cd /root/techassist-excel-recette
sed -i 's/^EXCEL_RECETTE_PROVIDER=deepseek$/EXCEL_RECETTE_PROVIDER=off/;s/^VISUAL_CONTEXT_AI_ENABLED=true$/VISUAL_CONTEXT_AI_ENABLED=false/;s/^VISUAL_CONTEXT_PILOT_ENABLED=true$/VISUAL_CONTEXT_PILOT_ENABLED=false/;s/^VISUAL_EXCEL_FILTER_PILOT_ENABLED=true$/VISUAL_EXCEL_FILTER_PILOT_ENABLED=false/;/^VISUAL_CONTEXT_DEEPSEEK_API_KEY=/d;/^EXCEL_RECETTE_PAID_APPROVED=/d' api.env
cd src
docker compose -f compose.excel-recette.yml up -d --force-recreate --wait excel-api
curl -fsS http://127.0.0.1:18798/health
docker compose -f compose.excel-recette.yml down
rm -f /root/techassist-excel-recette/excel.token
```
Fermer le tunnel et supprimer le seul jeton recette sur HP. Ne jamais supprimer le volume ni recréer la session pour réarmer. L'ancien projet 18797 est intact.
