const { pool } = require('../config/db');
const { OFFICIAL_ADVISORS } = require('../config/advisorsList');
const {
  standFromScreenId,
  screenIdsOf,
  nonAutosScreenIds,
  STANDS,
  isValidStand,
  isMailStand,
  screenIdsOfEvent
} = require('../config/stands');
const { isFairEvent, isCampaignEvent, getEventInfo, getCampaignInfo } = require('../config/events');

function deriveLeadStand(screenId) {
  const mapped = standFromScreenId(screenId);
  return mapped || 'autos';
}

// ID del cliente en el CRM (mve.mve_clientes). Nombre de la columna configurable (CRM_ID_COLUMN); por defecto 'cli_codigo'.
const CRM_ID_COLUMN = /^[A-Za-z_][A-Za-z0-9_]*$/.test(process.env.CRM_ID_COLUMN || '') ? process.env.CRM_ID_COLUMN : 'cli_codigo';

/**
 * Para los leads del canal Correo busca el ID de cliente del CRM, por el correo con el que se vinculó (crm_email)
 * o, si no hay vínculo, por el correo ingresado. Una sola consulta de solo lectura (cli_email indexado, sin LOWER()).
 * Nunca interrumpe el listado: si la consulta falla (columna distinta, sin permisos), los leads salen sin ID.
 */
async function attachCrmClientIds(rows) {
  const mailRows = rows.filter((r) => isMailStand(deriveLeadStand(r.screen_id)));
  if (mailRows.length === 0) return;

  const emailOf = (r) => String(r.crm_email || r.email || '').trim().toLowerCase();
  const emails = [...new Set(mailRows.map(emailOf).filter(Boolean))];
  if (emails.length === 0) return;

  try {
    const [crmRows] = await pool.query(
      `SELECT C.cli_email AS email, C.\`${CRM_ID_COLUMN}\` AS client_id
       FROM mve.mve_clientes C
       WHERE C.cli_email IN (?)
       ORDER BY (C.cli_celular IS NULL OR C.cli_celular = '') ASC`,
      [emails]
    );
    const idByEmail = new Map();
    crmRows.forEach((c) => {
      const key = String(c.email || '').trim().toLowerCase();
      if (key && !idByEmail.has(key)) idByEmail.set(key, c.client_id); // primera fila = la que tiene celular
    });
    mailRows.forEach((r) => {
      const id = idByEmail.get(emailOf(r));
      r.crm_client_id = id === undefined || id === null ? null : id;
    });
  } catch (error) {
    console.error('[Leads] No se pudo consultar el ID de cliente del CRM:', error.code || error.message);
  }
}

async function getLeads(req, res) {
  try {
    const requestedStand = (req.query && req.query.stand) ? String(req.query.stand).toLowerCase() : 'all';
    const filterByStand = isValidStand(requestedStand) ? requestedStand : null;

    // ?event=riobamba|ambato: todos los frentes de la ciudad (pantalla, kiosco y correo)
    const requestedEvent = (req.query && req.query.event) ? String(req.query.event).toLowerCase() : '';
    const filterByEvent = (isFairEvent(requestedEvent) || isCampaignEvent(requestedEvent)) ? requestedEvent : null;

    let whereSql = '';
    let params = [];
    if (filterByEvent) {
      whereSql = 'WHERE l.screen_id IN (?)';
      params = [screenIdsOfEvent(filterByEvent)];
    } else if (filterByStand === 'autos') {
      whereSql = 'WHERE (l.screen_id IS NULL OR l.screen_id NOT IN (?))';
      params = [nonAutosScreenIds()];
    } else if (filterByStand) {
      whereSql = 'WHERE l.screen_id IN (?)';
      params = [screenIdsOf(filterByStand)];
    }

    // Tope de filas por consulta (el admin pide un solo canal a la vez); el total real viaja aparte
    const requestedLimit = parseInt(req.query && req.query.limit, 10);
    const rowLimit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 2000) : 500;

    const [rows] = await pool.query(
      `SELECT l.id, l.name, l.email, l.phone, l.dream_destination, l.screen_id, l.device_id, l.created_at,
              l.assigned_to, l.crm_email,
              COALESCE(l.is_test, 0) AS is_test,
              s.ticket_code, s.redeemed, p.name AS prize_name,
              (SELECT COUNT(*) FROM leads l2 WHERE l2.device_id = l.device_id AND l.device_id != 'unknown') AS device_leads_count
       FROM leads l
       LEFT JOIN spins s ON s.lead_id = l.id
       LEFT JOIN prizes p ON s.prize_id = p.id
       ${whereSql}
       ORDER BY l.created_at DESC LIMIT ${rowLimit}`,
      params
    );

    // Totales reales por canal (no dependen del filtro ni del tope de filas)
    const [countRows] = await pool.query('SELECT screen_id, COUNT(*) AS n FROM leads GROUP BY screen_id');
    const totals = { all: 0, events: {} };
    Object.keys(STANDS).forEach((key) => { totals[key] = 0; });
    countRows.forEach((r) => {
      const st = deriveLeadStand(r.screen_id);
      totals[st] = (totals[st] || 0) + Number(r.n);
      totals.all += Number(r.n);
      const ev = STANDS[st] ? STANDS[st].event : 'autos';
      totals.events[ev] = (totals.events[ev] || 0) + Number(r.n);
    });

    await attachCrmClientIds(rows);

    const enriched = rows.map(r => {
      const st = deriveLeadStand(r.screen_id);
      return {
        ...r,
        stand: st,
        stand_label: STANDS[st]?.label || 'Autos',
        // Evento (ciudad) y frente por el que entró el lead; derivados del screen_id (ver config/stands.js)
        event: STANDS[st]?.event || 'autos',
        event_label: (getEventInfo(STANDS[st]?.event) || getCampaignInfo(STANDS[st]?.event) || {}).city || (getCampaignInfo(STANDS[st]?.event) || {}).label || null,
        front: STANDS[st]?.front || 'stand'
      };
    });

    // Un usuario con permiso solo de "Resumen" recibe los totales, pero NO los datos personales de los leads
    const perm = req.admin && req.admin.permissions ? req.admin.permissions.leads : 'edit';
    const canSeeLeads = !req.admin || perm === 'view' || perm === 'edit';
    res.json({
      success: true,
      stand: filterByStand || 'all',
      event: filterByEvent,
      count: canSeeLeads ? enriched.length : 0,
      totals,
      advisors: canSeeLeads ? OFFICIAL_ADVISORS : [],
      data: canSeeLeads ? enriched : []
    });
  } catch (error) {
    console.error('Error al listar leads:', error);
    res.status(500).json({ success: false, message: 'Error interno al consultar leads' });
  }
}

async function assignAdvisorToLead(req, res) {
  try {
    const leadId = parseInt(req.params.id, 10);
    if (!leadId || Number.isNaN(leadId)) {
      return res.status(400).json({ success: false, message: 'ID de lead inválido' });
    }

    const rawAdvisor = req.body?.assigned_to;
    const cleanInput = typeof rawAdvisor === 'string' ? rawAdvisor.trim().toUpperCase() : '';

    let canonicalAdvisor = null;
    if (cleanInput !== '') {
      const matched = OFFICIAL_ADVISORS.find((adv) => adv.toUpperCase() === cleanInput);
      if (!matched) {
        return res.status(400).json({
          success: false,
          message: 'El nombre ingresado no pertenece a la lista oficial de asesores.'
        });
      }
      canonicalAdvisor = matched;
    }

    await pool.query('UPDATE leads SET assigned_to = ? WHERE id = ?', [canonicalAdvisor, leadId]);

    return res.json({
      success: true,
      lead_id: leadId,
      assigned_to: canonicalAdvisor,
      data: {
        lead_id: leadId,
        assigned_to: canonicalAdvisor
      },
      message: canonicalAdvisor ? `Asignado a ${canonicalAdvisor}` : 'Asignación removida'
    });
  } catch (error) {
    console.error('Error al asignar asesor al lead:', error);
    return res.status(500).json({ success: false, message: 'Error interno al asignar asesor' });
  }
}

async function getMetrics(req, res) {
  try {
    const requestedStand = (req.query && req.query.stand) ? String(req.query.stand).toLowerCase() : 'all';
    const filterByStand = isValidStand(requestedStand) ? requestedStand : null;
    const fordScreens = screenIdsOf('ford');
    const mailScreens = screenIdsOf('mail');
    const nonAutosScreens = nonAutosScreenIds();

    const requestedEvent = (req.query && req.query.event) ? String(req.query.event).toLowerCase() : '';
    const filterByEvent = (isFairEvent(requestedEvent) || isCampaignEvent(requestedEvent)) ? requestedEvent : null;

    let leadStandClause = '';
    let spinStandClause = '';
    let standParams = [];

    if (filterByEvent) {
      leadStandClause = ' AND screen_id IN (?)';
      spinStandClause = ' AND s.screen_id IN (?)';
      standParams = [screenIdsOfEvent(filterByEvent)];
    } else if (filterByStand === 'autos') {
      leadStandClause = ' AND (screen_id IS NULL OR screen_id NOT IN (?))';
      spinStandClause = ' AND (s.screen_id IS NULL OR s.screen_id NOT IN (?))';
      standParams = [nonAutosScreens];
    } else if (filterByStand) {
      leadStandClause = ' AND screen_id IN (?)';
      spinStandClause = ' AND s.screen_id IN (?)';
      standParams = [screenIdsOf(filterByStand)];
    }

    const [[leadCount]] = await pool.query(
      `SELECT COUNT(*) AS total_leads FROM leads WHERE (is_test = 0 OR is_test IS NULL)${leadStandClause}`,
      standParams
    );
    const [[spinCount]] = await pool.query(
      `SELECT COUNT(*) AS total_spins FROM spins s WHERE (s.is_test = 0 OR s.is_test IS NULL)${spinStandClause}`,
      standParams
    );
    const [[testSpinCount]] = await pool.query(
      `SELECT COUNT(*) AS total_test_spins FROM spins s WHERE s.is_test = 1${spinStandClause}`,
      standParams
    );
    const [[redeemedCount]] = await pool.query(
      `SELECT COUNT(*) AS total_redeemed FROM spins s WHERE s.redeemed = 1 AND (s.is_test = 0 OR s.is_test IS NULL)${spinStandClause}`,
      standParams
    );
    const [[deviceCount]] = await pool.query(
      `SELECT COUNT(DISTINCT device_id) AS total_devices FROM leads WHERE device_id != "unknown" AND (is_test = 0 OR is_test IS NULL)${leadStandClause}`,
      standParams
    );

    const [topDestinations] = await pool.query(
      `SELECT dream_destination, COUNT(*) AS count FROM leads WHERE (is_test = 0 OR is_test IS NULL)${leadStandClause} GROUP BY dream_destination ORDER BY count DESC LIMIT 5`,
      standParams
    );

    const [recentPrizes] = await pool.query(
      `SELECT p.name AS prize, COUNT(s.id) AS count 
       FROM spins s 
       JOIN prizes p ON s.prize_id = p.id 
       WHERE (s.is_test = 0 OR s.is_test IS NULL)${spinStandClause}
       GROUP BY p.name 
       ORDER BY count DESC`,
      standParams
    );

    // Detección de dispositivos sospechosos (más de 1 lead por dispositivo, excluyendo pruebas)
    const [suspiciousDevices] = await pool.query(
      `SELECT device_id, COUNT(*) AS leads_count, GROUP_CONCAT(name SEPARATOR ', ') AS names
       FROM leads
       WHERE device_id != 'unknown' AND (is_test = 0 OR is_test IS NULL)${leadStandClause}
       GROUP BY device_id
       HAVING COUNT(*) > 1
       ORDER BY leads_count DESC LIMIT 10`,
      standParams
    );

    // Desglose por stand (siempre disponible para mostrar comparativa en Admin)
    const [[autosLeadsRow]] = await pool.query(
      'SELECT COUNT(*) AS count FROM leads WHERE (is_test = 0 OR is_test IS NULL) AND (screen_id IS NULL OR screen_id NOT IN (?))',
      [nonAutosScreens]
    );
    const [[fordLeadsRow]] = await pool.query(
      'SELECT COUNT(*) AS count FROM leads WHERE (is_test = 0 OR is_test IS NULL) AND screen_id IN (?)',
      [fordScreens]
    );
    const [[autosSpinsRow]] = await pool.query(
      'SELECT COUNT(*) AS count FROM spins WHERE (is_test = 0 OR is_test IS NULL) AND (screen_id IS NULL OR screen_id NOT IN (?))',
      [nonAutosScreens]
    );
    const [[fordSpinsRow]] = await pool.query(
      'SELECT COUNT(*) AS count FROM spins WHERE (is_test = 0 OR is_test IS NULL) AND screen_id IN (?)',
      [fordScreens]
    );

    const [[mailLeadsRow]] = await pool.query(
      'SELECT COUNT(*) AS count FROM leads WHERE (is_test = 0 OR is_test IS NULL) AND screen_id IN (?)',
      [mailScreens]
    );
    const [[mailSpinsRow]] = await pool.query(
      'SELECT COUNT(*) AS count FROM spins WHERE (is_test = 0 OR is_test IS NULL) AND screen_id IN (?)',
      [mailScreens]
    );

    const [[kioskLeadsRow]] = await pool.query(
      'SELECT COUNT(*) AS count FROM leads WHERE (is_test = 0 OR is_test IS NULL) AND screen_id IN (?)',
      [screenIdsOf('kiosk')]
    );
    const [[kioskSpinsRow]] = await pool.query(
      'SELECT COUNT(*) AS count FROM spins WHERE (is_test = 0 OR is_test IS NULL) AND screen_id IN (?)',
      [screenIdsOf('kiosk')]
    );

    // Ferias (Riobamba / Ambato): desglose por frente
    const fairStands = Object.values(STANDS).filter((st) => st.prizePool);
    const fairBreakdown = {};
    for (const st of fairStands) {
      const [[fl]] = await pool.query(
        'SELECT COUNT(*) AS count FROM leads WHERE (is_test = 0 OR is_test IS NULL) AND screen_id IN (?)',
        [st.screenIds]
      );
      const [[fs]] = await pool.query(
        'SELECT COUNT(*) AS count FROM spins WHERE (is_test = 0 OR is_test IS NULL) AND screen_id IN (?)',
        [st.screenIds]
      );
      fairBreakdown[st.key] = { leads: fl.count, spins: fs.count };
    }

    res.json({
      success: true,
      stand: filterByStand || 'all',
      event: filterByEvent,
      data: {
        totalLeads: leadCount.total_leads,
        totalSpins: spinCount.total_spins,
        totalTestSpins: testSpinCount.total_test_spins,
        totalRedeemed: redeemedCount.total_redeemed,
        totalDevices: deviceCount.total_devices,
        topDestinations,
        recentPrizes,
        suspiciousDevices,
        byStand: {
          autos: {
            leads: autosLeadsRow.count,
            spins: autosSpinsRow.count
          },
          ford: {
            leads: fordLeadsRow.count,
            spins: fordSpinsRow.count
          },
          mail: {
            leads: mailLeadsRow.count,
            spins: mailSpinsRow.count
          },
          kiosk: {
            leads: kioskLeadsRow.count,
            spins: kioskSpinsRow.count
          },
          ...fairBreakdown
        }
      }
    });
  } catch (error) {
    console.error('Error al consultar métricas:', error);
    res.status(500).json({ success: false, message: 'Error interno al calcular métricas' });
  }
}

module.exports = {
  getLeads,
  assignAdvisorToLead,
  getMetrics
};

