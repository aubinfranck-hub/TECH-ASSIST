/** Justificatif interne d'encaissement, PAS facture fiscale normalisée. */
export function paymentReceipt(order: { id: string; status: string; amount_fcfa: number; paid_at?: Date | string | null;
  plan_name?: string | null; jeko_transaction_id?: string | null; paid_by_technician_id?: string | null }) {
  if (order.status !== 'paid' || Number(order.amount_fcfa) <= 0 || !order.paid_at
      || (!order.jeko_transaction_id && !order.paid_by_technician_id)) return null;
  return {
    type: 'payment_receipt' as const,
    reference: order.id,
    amountFcfa: Number(order.amount_fcfa), currency: 'XOF' as const,
    paidAt: order.paid_at, description: order.plan_name ?? 'Assistance TechAssist',
    channel: order.jeko_transaction_id ? 'jeko' : 'manual',
    // Cette référence est retournée uniquement sur le parcours propriétaire authentifié.
    transactionId: order.jeko_transaction_id ?? null,
  };
}
