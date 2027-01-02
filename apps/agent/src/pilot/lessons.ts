/** Leçons intégrées : elles marchent sans serveur ni IA. */
import type { PilotPlanner, PilotStep } from './pilot.js';

const cell = (c: string, text: string, say: string): PilotStep => ({ action: 'cell', cell: c, text, say });
const cad = (text: string, say: string): PilotStep => ({ action: 'cad', text, say });

const EXCEL: PilotStep[] = [
  cell('A1', 'Produit', 'J’ouvre Excel sur un classeur neuf. En A1 j’écris le titre de la première colonne.'),
  cell('B1', 'Quantité', 'B1 : la quantité.'),
  cell('C1', 'Prix', 'C1 : le prix unitaire.'),
  cell('D1', 'Total', 'D1 : le total de chaque ligne.'),
  cell('A2', 'Stylo', 'Première ligne de vente.'),
  cell('B2', '10', 'Dix stylos.'),
  cell('C2', '200', 'À 200 l’unité.'),
  cell('D2', '=B2*C2', 'Une formule commence toujours par =. Ici =B2*C2 : quantité multipliée par prix.'),
  cell('A3', 'Cahier', 'Deuxième ligne.'),
  cell('B3', '5', 'Cinq cahiers.'),
  cell('C3', '500', 'À 500.'),
  cell('D3', '=B3*C3', 'La même formule, avec les cellules de la ligne 3.'),
  cell('C4', 'Total général', 'Je prépare la ligne des totaux.'),
  cell('D4', '=SUM(D2:D3)', 'SOMME additionne une plage : =SOMME(D2:D3), de D2 jusqu’à D3.'),
  cell('C5', 'Moyenne', 'Maintenant la moyenne.'),
  cell('D5', '=AVERAGE(D2:D3)', 'La formule est =MOYENNE(D2:D3).'),
  cell('C6', 'Plus grand', 'Puis le plus grand montant.'),
  cell('D6', '=MAX(D2:D3)', '=MAX(D2:D3) donne la plus grande valeur.'),
  cell('C7', 'Objectif', 'Enfin, une condition.'),
  cell('D7', '=IF(D4>=5000,"Atteint","Non atteint")', '=SI(condition; si vrai; si faux) : si le total atteint 5000, Excel écrit « Atteint ». Changez une quantité pour voir le résultat bouger.'),
];

const AUTOCAD: PilotStep[] = [
  cad('_RECTANG 0,0 100,60', 'J’ouvre AutoCAD sur un dessin neuf. RECTANG : on donne un coin (0,0) puis le coin opposé (100,60).'),
  cad('_ZOOM _E', 'ZOOM puis E (étendu) : tout le dessin revient à l’écran.'),
  cad('_CIRCLE 50,30 15', 'CIRCLE : le centre (50,30) puis le rayon (15).'),
  cad('_LINE 0,0 100,60 ', 'LINE : point de départ, point d’arrivée. Ici la diagonale.'),
  cad('_DIMLINEAR 0,0 100,0 50,-15', 'DIMLINEAR cote une longueur : les deux points, puis la place de la cote.'),
  cad('_ZOOM _E', 'Et on recadre. Voilà un premier plan coté.'),
];

export function lessonFor(goal: string): PilotPlanner | null {
  const g = goal.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const steps = /autocad|auto cad/.test(g) ? AUTOCAD : /excel|formule/.test(g) && /formule|somme|calcul/.test(g) ? EXCEL : null;
  if (!steps) return null;
  // Une leçon générale seulement : une question précise (« coter un cercle ») revient à l'IA.
  if (!/montre|apprend|comment|formation|formules?\b|lecon|cours/.test(g)) return null;
  let i = 0;
  return { offline: true, next: async () => steps[i++] ?? { action: 'done', say: 'La leçon est terminée. Le document neuf reste ouvert : essayez à votre tour.' } };
}
