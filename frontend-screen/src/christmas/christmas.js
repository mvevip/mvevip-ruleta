// Temporada navideña: 1-dic a 6-ene (hora local del dispositivo). ?navidad=1 la fuerza, ?navidad=0 la apaga (pruebas / emergencias).
export function isChristmasSeason(now = new Date()) {
  try {
    const q = new URLSearchParams(window.location.search).get('navidad');
    if (q === '1') return true;
    if (q === '0') return false;
  } catch { /* sin window */ }
  const m = now.getMonth(); // 0 = enero
  const d = now.getDate();
  return m === 11 || (m === 0 && d <= 6);
}
