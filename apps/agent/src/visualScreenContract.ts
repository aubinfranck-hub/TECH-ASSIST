/** Future opt-in adapter contract. No network implementation or provider key in this branch. */
export type VisualScreenConsent = {
  sessionId: string;
  requestId: string;
  question: string;
  image: string;
  mimeType: 'image/jpeg';
  consent: true;
  reviewed: true;
};
export type VisualScreenProposal = {
  proposalId: string;
  reply: string; // Display only, never a command, action id or click instruction.
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function prepareVisualScreenRequest(value: unknown): { sessionId: string; body: Omit<VisualScreenConsent, 'sessionId' | 'reviewed'> } | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v.consent !== true || v.reviewed !== true || typeof v.sessionId !== 'string' || !uuid.test(v.sessionId)
    || typeof v.requestId !== 'string' || !uuid.test(v.requestId)
    || typeof v.question !== 'string' || !v.question.trim() || v.question.length > 200
    || v.mimeType !== 'image/jpeg' || typeof v.image !== 'string' || !v.image.length || v.image.length > 400_000
    || v.image.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(v.image)) return null;
  const image = Buffer.from(v.image, 'base64');
  if (image.length < 5 || image[0] !== 255 || image[1] !== 216 || image[2] !== 255
    || image[image.length - 2] !== 255 || image[image.length - 1] !== 217) return null;
  return { sessionId: v.sessionId, body: { requestId: v.requestId, question: v.question.trim(), image: v.image, mimeType: 'image/jpeg', consent: true } };
}
