/** Numéro au format international pour wa.me (06… / 07… au Maroc → 2126…). Vide si inutilisable. */
export function waNumber(raw: string) {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("0")) d = `212${d.slice(1)}`;
  return d.length >= 9 ? d : "";
}

export const waLink = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
