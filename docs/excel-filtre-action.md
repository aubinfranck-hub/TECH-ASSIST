# Filtrage Excel réel, réversible et confirmé (Windows)

Le module s'attache uniquement à l'instance Excel déjà ouverte et volontairement activée via [Marshal.GetActiveObject](https://learn.microsoft.com/fr-fr/dotnet/api/system.runtime.interopservices.marshal.getactiveobject?view=netframework-4.8.1). HWND Excel et fenêtre sélectionnée doivent correspondre ; classeur/feuille actifs et identité COM sont vérifiés à nouveau après consentement. Ne lance jamais Excel, n'ouvre aucun fichier, ne lit aucun nom de classeur/feuille, en-tête, .Value, .Value2 ou formule de cellule.

## Test physique autorisé (hors API)

1. Ouvrir soi-même le CSV de test dans Excel. Sélectionner la plage A1:B13, en-têtes inclus, ou une cellule d'une table existante (filtre visible sans filtre actif). Fermer toute fenêtre sensible et quitter le mode édition. Laisser les autres documents intacts.
2. Exécuter l'EXE Windows privé vérifié (pas le canal de mise à jour), en PowerShell :
```powershell
.\tech-assist-agent-console.exe --visual-excel-filter-local --excel-filter-request 'Filtrer la colonne A sur « Sérum »'
```
3. Confirmer la sélection et activer Excel dans les 12 secondes. TechAssist relève la géométrie/visibilité uniquement. Vérifier l'aperçu : plage A1:B13, colonne A, critère Sérum, 12 lignes avant. Confirmer le filtre ; réactiver la même fenêtre dans les 12 secondes. Aucun clic n'est automatisé.
4. Le module applique uniquement l'égalité explicite via [Range.AutoFilter](https://learn.microsoft.com/fr-fr/office/vba/api/excel.range.autofilter). Il relit la plage [AutoFilter.Range](https://learn.microsoft.com/en-us/office/vba/api/excel.autofilter.range), le champ actif et [Filter.Criteria1](https://learn.microsoft.com/en-us/office/vba/api/excel.filter.criteria1), et compte le nombre de lignes visibles via leurs métadonnées Hidden (pas de contenu). Le résultat attendu du CSV fourni est 12 -> 3. La boîte de résultat montre le critère exact et le nombre; console EXCEL_FILTER_VERIFIED before=12 after=3 sans critère personnel.
5. « Non » conserve le filtre dans Excel sans sauvegarder. « Oui » demande d'annuler ce filtre dans la même fenêtre et seulement si l'état est encore identique; [AutoFilter.ShowAllData](https://learn.microsoft.com/fr-fr/office/vba/api/excel.autofilter.showalldata) pour un filtre préexistant inactif, ou retrait du filtre nouvellement créé. Relit 12 lignes restaurées; console EXCEL_FILTER_UNDO_VERIFIED restored=12. Ni Save, ni Close, ni Quit. Excel peut marquer le classeur modifié en raison de la vue; l'utilisateur décide s'il veut sauvegarder.

Limites fail closed : plage/table ambigüe, feuille protégée, classeur lecture seule ou instance différente, filtre déjà actif, lignes déjà masquées, >1000 lignes de données ou >30 colonnes, colonne non confirmée ou critère non littéral. Si une relecture échoue après application, ne présume pas réussite et ne restaure pas aveuglément. Ce parcours exige un Excel Windows déjà installé et accessible au même utilisateur ; pas d'élévation ni contournement de consentement.

## Action connectée (pilote uniquement)

Dans Assistance visuelle -> Aide aux applications, saisir une demande explicite (« Filtrer la colonne A sur « Sérum » », ou « colonne active sur Oui ») puis choisir « Filtrer Excel • action connectée confirmée ». Le statut gratuit vérifie pilote, quota et flag VISUAL_EXCEL_FILTER_PILOT_ENABLED avant lecture. Le serveur utilise exclusivement VISUAL_CONTEXT_DEEPSEEK_API_KEY, distinct de DEEPSEEK_API_KEY. Tous nouveaux flags sont false par défaut.

Le modèle reçoit après consentement uniquement la demande, le type de plage, les lettres de colonnes, colonne active et IDs opaques. Aucun nom d'en-tête/de fichier, adresse précise, valeur ou ligne transmise. Il peut proposer un ID réellement envoyé et le critère littéral explicitement présent dans la demande, ou demander clarification. Un nom d'en-tête seul n'est pas deviné : préciser lettre ou sélectionner la colonne active. Le client compare le plan à la demande et à l'état COM local, puis demande confirmation spécifique. Pas d'exécution de code du modèle. Budget partagé du pilote, une tentative, aucun fallback/retry automatique. Mode local sans IA reste séparé.

CI : tests du parseur, limites, comptage via fixture de métadonnées (pas Office réel), vrai HTTP/PG avec fournisseur mock, tests de sécurité du code COM. Le filtrage Excel réel dépend du poste propriétaire et doit être vérifié physiquement. Aucune valeur de cellule du CSV n'est lue par TechAssist; les résultats sont seulement nombres de lignes visibles et état du filtre.
