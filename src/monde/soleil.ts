/**
 * Position du soleil à Lomé, un 15 décembre. Calcul astronomique simple, sans three.js,
 * vérifié par les tests contre les horaires de lever et de coucher relevés pour le projet.
 */
const RAD = Math.PI / 180;
const LATITUDE = 6.13 * RAD;
const DECLINAISON = -23.27 * RAD;
const MIDI_SOLAIRE = 11 + 50 / 60;

/** Direction unitaire vers le soleil (x = est, y = haut, z = sud) et hauteur en degrés. */
export function soleilA(heure: number): { x: number; y: number; z: number; hauteur: number } {
  const h = (heure - MIDI_SOLAIRE) * 15 * RAD;
  const y = Math.sin(LATITUDE) * Math.sin(DECLINAISON) + Math.cos(LATITUDE) * Math.cos(DECLINAISON) * Math.cos(h);
  const nord = Math.cos(LATITUDE) * Math.sin(DECLINAISON) - Math.sin(LATITUDE) * Math.cos(DECLINAISON) * Math.cos(h);
  return { x: -Math.cos(DECLINAISON) * Math.sin(h), y, z: -nord, hauteur: Math.asin(y) / RAD };
}
