"use client";

/**
 * Télécharge un élément de la page en PDF A4, sur plusieurs pages si besoin (capture de l'écran,
 * fidèle à ce qui est affiché). Les éléments .no-print sont masqués pendant la capture.
 */
export async function downloadElementPdf(el: HTMLElement, filename: string) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const hidden = Array.from(el.querySelectorAll<HTMLElement>(".no-print"));
  hidden.forEach((h) => (h.style.visibility = "hidden"));
  try {
    const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const margin = 10;
    const w = 210 - margin * 2;
    const pageH = 297 - margin * 2;
    // Hauteur d'une page A4 en pixels de la capture.
    const slice = Math.floor((canvas.width * pageH) / w);
    for (let y = 0, page = 0; y < canvas.height; y += slice, page++) {
      const part = document.createElement("canvas");
      part.width = canvas.width;
      part.height = Math.min(slice, canvas.height - y);
      part.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, part.height, 0, 0, canvas.width, part.height);
      if (page > 0) doc.addPage();
      doc.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, w, (part.height * w) / canvas.width);
    }
    doc.save(`${filename.replace(/[^\p{L}\p{N}_-]+/gu, "-")}.pdf`);
  } finally {
    hidden.forEach((h) => (h.style.visibility = ""));
  }
}
