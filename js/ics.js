/**
 * CERO · calendario: archivo .ics con recordatorios y enlaces a Google Calendar / WhatsApp.
 * Módulo puro (sin DOM), probado en tests/.
 */

const compact = (iso) => iso.replace(/-/g, '');
function sigDia(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}
/** Escapa texto según RFC 5545. */
export function icsText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
/** Corta líneas largas a 75 octetos (aprox. por caracteres) como pide el estándar. */
function fold(line) {
  if (line.length <= 74) return line;
  const parts = [];
  for (let i = 0; i < line.length; i += 73) parts.push((i ? ' ' : '') + line.slice(i, i + 73));
  return parts.join('\r\n');
}
const fmt = (c) => '$' + (c / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * pagos: [{ debtId, alias, fecha, monto, recargo? }]
 * Cada pago es un evento de día completo con dos avisos: N días antes y el mismo día a las 9:00.
 */
export function buildICS(pagos, { anticipacion = 3, stamp = '20260101T000000Z' } = {}) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CERO//Recordatorios de pago//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:CERO · Pagos'];
  for (const p of pagos) {
    const desc = `Pago de ${p.alias} por ${fmt(p.monto)}.${p.recargo ? ` Si se atrasa\\, recargo de ${fmt(p.recargo)}.` : ''} Al pagar\\, márcalo como Pagado en CERO.`;
    L.push('BEGIN:VEVENT',
      `UID:${p.debtId}-${p.fecha}@cero.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(p.fecha)}`,
      `DTEND;VALUE=DATE:${compact(sigDia(p.fecha))}`,
      fold(`SUMMARY:${icsText(`Pagar ${p.alias} · ${fmt(p.monto)}`)}`),
      fold(`DESCRIPTION:${desc.replace(/\r?\n/g, '\\n')}`),
      'TRANSP:TRANSPARENT');
    if (anticipacion > 0) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${icsText(`En ${anticipacion} días pagas ${p.alias}`)}`), `TRIGGER:-P${anticipacion}D`, 'END:VALARM');
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${icsText(`Hoy pagas ${p.alias}`)}`), 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}

/** Enlace para agregar un pago a Google Calendar (abre en el navegador). */
export function googleCalendarLink(p) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Pagar ${p.alias} · ${fmt(p.monto)}`,
    dates: `${compact(p.fecha)}/${compact(sigDia(p.fecha))}`,
    details: `Recordatorio de CERO. Pago de ${p.alias} por ${fmt(p.monto)}.${p.recargo ? ` Si se atrasa, recargo de ${fmt(p.recargo)}.` : ''}`,
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** Texto de recordatorio para mandar por WhatsApp (a ti o a tu pareja). */
export function whatsappText(pagos, fdate) {
  if (!pagos.length) return 'CERO: no tienes pagos de deuda próximos.';
  const lineas = pagos.map((p) => `• ${fdate(p.fecha)}: ${p.alias} ${fmt(p.monto)}${p.nivel === 'vencido' ? ' (VENCIDO)' : ''}`);
  const total = pagos.reduce((a, p) => a + p.monto, 0);
  return `CERO · Pagos próximos\n${lineas.join('\n')}\nTotal: ${fmt(total)}\nPagar a tiempo evita recargos.`;
}
export const whatsappLink = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
