# TechAssist — recette facturation et encaissement Jèko

Périmètre : offres existantes à l'usage, complément technicien, session partenaire et abonnement déjà présent. Aucun changement du prix catalogue, du lancement gratuit ni du statut des contrats entreprise. L'espace Admin > Facturation affiche les commandes facturables, états, totaux historiques des écritures, reçus internes et demandes à réconcilier. Un reçu est un justificatif interne, **pas une facture fiscale FNE**, pas un relevé bancaire ni une preuve d'un remboursement externe.

## Flux

1. Commande créée à partir du tarif serveur. Le prix et la formule sont figés pour cet identifiant ; choisir une autre formule annule et remplace uniquement une commande sans checkout.
2. Le serveur réserve la commande en base et crée une demande Jèko unique, mémorise magasin, mode, montant en centimes, identifiant demande et URL HTTPS Jèko. Une demande répétée avec la même méthode réutilise le lien ; aucun second POST en cas de doute (timeout, crash, réponse ambiguë).
3. Le retour navigateur n'est qu'indicatif. La notification Jèko doit être signée sur le corps brut et correspondre à la demande persistée, au magasin, à la méthode, au montant exact, à XOF et à la référence commande. Deux transactions ou demandes portant la même preuve ne peuvent pas payer deux commandes.
4. Le paiement, son audit et l'ouverture de droits (abonnement ou complément) sont atomiques. L'activation d'un abonnement renouvelle dans l'ordre, sans raccourcir la période. Toute confirmation manuelle est bloquée lorsqu'une demande Jèko est ouverte.
5. En cas de doute, l'administrateur retrouve l'identifiant de demande dans le tableau Jèko **du magasin correct**, choisit Vérifier dans Facturation. Seule une lecture GET authentifiée et correspondant exactement à la commande peut confirmer la transaction. Aucun nouveau paiement n'est créé. Les demandes non abouties restent à vérifier ; aucune annulation ou relance automatique tant que l'échec n'est pas établi. Aucun remboursement Jèko ni transfert n'est effectué par cette version.

## Configuration avant activation réelle

- Vérifier magasin marchand et identifiant TechAssist. **Ne pas remplacer un webhook d'un autre produit**, ni utiliser les clés/l'identité d'un autre marchand sans autorisation. Jèko n'autorise qu'une URL par magasin plus une URL globale.
- Variables API (secrets côté serveur uniquement) : `JEKO_API_KEY`, `JEKO_API_KEY_ID`, `JEKO_STORE_ID`, `PAYMENT_WEBHOOK_SECRET`, `PUBLIC_WEB_URL` (HTTPS) et `JEKO_WEBHOOK_AMOUNT_UNIT` (une seule unité ; `cents` par défaut, `fcfa` uniquement après constat réel documenté). Le POST de création utilise toujours `amountCents = FCFA × 100`. La documentation Checkout montre le même entier à la création et dans la transaction ; valider impérativement l'unité effective du webhook sur un petit pilote convenu, avant ouverture.
- Webhook magasin : `https://<api-techassist>/api/payments/webhook`, événement TRANSACTION_COMPLETED. Secret à conserver côté serveur. Aucune valeur de secret dans Git ou les logs.
- Avant mise à niveau : recenser les anciens liens/demandes déjà ouverts (pas de demande historique persistée), rapprocher avec le tableau Jèko, ne pas supposer qu'un ancien paiement est impayé. Un ancien lien générique ne confirme plus automatiquement une commande.
- Vérifier les plans actuellement activés et la variable de lancement gratuit avec le propriétaire, sans changer les prix ici. Les entreprises ont des contrats existants ; pas de prélèvement récurrent ni d'émission automatique FNE dans ce lot.

## Tests et limites

Recette PostgreSQL, création HTTP fournisseur simulée, signature HMAC réelle localement, idempotence, réservation incertaine, réconciliation GET simulée. Aucun paiement réel ni émission fiscale exécuté. Les clients/agents actuels continuent à interroger le serveur lors de l'attente de confirmation. La demande abonnement utilise le même bloc de paiement ; le choix d'un abonnement dans les nouvelles interfaces ne fait pas partie de ce correctif.

Documentation officielle :
- https://developer.jeko.africa/docs/payments/checkout
- https://developer.jeko.africa/docs/webhooks/integration
- https://developer.jeko.africa/docs/webhooks/best-practices
- https://developer.jeko.africa/docs/payments/integration
