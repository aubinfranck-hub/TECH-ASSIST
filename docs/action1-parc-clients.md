# Parc clients : pilote Action1

## Périmètre
Administration TechAssist → Parc clients : liste des postes Windows, état de
connexion, dernière connexion fournie par Action1, correctifs critiques et autres.
Aucune installation, mise à jour, exécution de script, session distante ou
modification de machines. RustDesk conserve son parcours de consentement.
Le pilote est réservé au rôle administrateur TechAssist existant.

## Configuration du pilote (côté serveur uniquement)
1. Créer une organisation **de test** avec un PC Windows autorisé.
2. Dans Action1, créer une paire Client ID / Client Secret par organisation, avec
   un rôle limité à cette organisation et au droit de consultation `view_endpoints`.
   Ne jamais utiliser une clé de déploiement ou de contrôle à distance.
3. Dans les variables sécurisées de l'API TechAssist, configurer
   `ACTION1_INVENTORY_ORGS` avec un tableau JSON. Exemple fictif (à remplacer;
   ne jamais committer les valeurs réelles ni les envoyer dans un chat) :

```json
[{"id":"pilote","label":"Entreprise de test","orgId":"11111111-1111-4111-8111-111111111111","host":"app.eu.action1.com","clientId":"EXEMPLE","clientSecret":"EXEMPLE"}]
```

Le domaine est celui de la commande de test fournie par Action1. La fiche
utilise le contrat OpenAPI 3.1 publié pour l'API 3.0 à la date de l'intégration.
Vérifier la version régionale (v3/v4) avant activation ; ne pas activer si v3 est
indisponible. En l'absence de configuration, aucun appel fournisseur n'est fait.
Aucune clé n'est communiquée au navigateur.

## Contrôles
- HTTP : jeton administrateur obligatoire, techniciens/partenaires refusés,
  identifiant local déclaré seulement, contrôle de l'organisation dans chaque item.
- API : OAuth, requêtes GET de parc uniquement, pagination reconstruite, cache
  une minute par organisation, plafond de 25 appels/minute pour un serveur.
  Pas de cumul entre entreprises. Pas de réponse partielle en cas d'erreur.
- Les comptes non retournés sont inconnus et non égaux à zéro. Les données
  d'identité utilisateur, IP, MAC et autres attributs ne sont pas exposées.
- Tests : `npm run test --workspace apps/api -- --run src/__tests__/action1Inventory.test.ts`
  puis builds API et web.
- Recette réelle : vérifier le parc de test dans Action1, comparer nom, état et
  comptes de correctifs dans TechAssist, ajouter une seconde organisation de
  test et vérifier l'isolation. Ne pas enrôler de postes clients sans autorisation.
  Les tests automatisés utilisent uniquement des réponses simulées, ne prouvent
  pas une connexion réelle à un tenant.

Sources : [API Action1](https://app.action1.com/apidocs/),
[authentification](https://www.action1.com/api-documentation/authentication/),
[organisations](https://www.action1.com/documentation/action1-organizations-and-enterprises/).
