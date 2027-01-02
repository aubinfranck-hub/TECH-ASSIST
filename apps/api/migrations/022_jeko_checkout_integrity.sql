-- Une demande d'encaissement par commande, liée à son montant serveur et à son magasin.
-- Aucun changement de tarifs ni activation de service de paiement.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS jeko_state TEXT CHECK (jeko_state IN ('creating','pending','uncertain','confirmed'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS jeko_store_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS jeko_method TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS jeko_amount_cents BIGINT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS jeko_amount_unit TEXT CHECK (jeko_amount_unit IN ('cents','fcfa'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS jeko_request_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS jeko_checkout_url TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS jeko_transaction_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_jeko_request_unique ON orders(jeko_request_id) WHERE jeko_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_jeko_transaction_unique ON orders(jeko_transaction_id) WHERE jeko_transaction_id IS NOT NULL;
