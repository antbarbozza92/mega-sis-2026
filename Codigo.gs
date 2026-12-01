const SHEET_BETS = 'Apostas';
const SHEET_CONFIG = 'Config';
const DRIVE_FOLDER_NAME = 'Bolao_Mega_Da_Virada_Comprovantes';
const MIN_NUMBER = 1;
const MAX_NUMBER = 60;
const NUMBERS_PER_BET = 6;
const MAX_BETS_PER_BATCH = 20;
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB

// Opcional: '2026-12-31T14:00:00-03:00' ou ''
const DEADLINE_ISO = '';

function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Bolão Mega da Virada — Jogos, Pix e Conferência')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
}

function getOrCreateBetsSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_BETS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_BETS);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Data/Hora', 'Nome', 'E-mail', 'Telefone', 'Números', 'Status', 'Comprovante']);
  }
  return sheet;
}

function getOrCreateConfigSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_CONFIG);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_CONFIG);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Chave', 'Valor']);
    sheet.appendRow(['PIX_CHAVE', '']);
    sheet.appendRow(['PIX_NOME', 'Responsavel do Bolao']);
    sheet.appendRow(['PIX_CIDADE', 'IMPERATRIZ']);
    sheet.appendRow(['PIX_VALOR', '0.00']);
    sheet.appendRow(['PIX_PAYLOAD', '']);
    sheet.appendRow(['NUMEROS_SORTEADOS', '']);
  }
  return sheet;
}

function getConfigMap() {
  const sheet = getOrCreateConfigSheet();
  const lastRow = sheet.getLastRow();
  const map = {
    PIX_CHAVE: '',
    PIX_NOME: 'Responsavel do Bolao',
    PIX_CIDADE: 'IMPERATRIZ',
    PIX_VALOR: '',
    PIX_PAYLOAD: '',
    NUMEROS_SORTEADOS: ''
  };

  if (lastRow <= 1) return map;

  const rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  rows.forEach(([k, v]) => {
    const key = String(k || '').trim().toUpperCase();
    if (Object.prototype.hasOwnProperty.call(map, key)) {
      map[key] = String(v || '').trim();
    }
  });
  return map;
}

function parseDrawnNumbers(raw) {
  const str = String(raw || '').trim();
  if (!str) return [];

  const parts = str.split(/[\s,;\-]+/).map(s => s.trim()).filter(Boolean);
  if (parts.length !== NUMBERS_PER_BET) return [];

  const set = new Set();
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < MIN_NUMBER || n > MAX_NUMBER || set.has(n)) {
      return [];
    }
    set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

function parseBetNumbersFormatted(formattedStr) {
  return String(formattedStr || '')
    .split('-')
    .map(s => Number(s.trim()))
    .filter(n => Number.isInteger(n) && n >= MIN_NUMBER && n <= MAX_NUMBER);
}

function crc16Ccitt(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
      } else {
        crc = (crc << 1) & 0xFFFF;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function emvField(id, value) {
  const val = String(value || '');
  const len = String(val.length).padStart(2, '0');
  return `${id}${len}${val}`;
}

function sanitizeAscii(text, maxLen) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 .\-]/g, '')
    .trim()
    .slice(0, maxLen);
}

function formatPixKey(rawKey) {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('@') || trimmed.length > 20 || /[A-Za-z]/.test(trimmed)) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) {
    return digits.startsWith('55') ? `+${digits}` : `+55${digits}`;
  }
  return trimmed;
}

function buildPixPayloadWithAmount(cfg, amountOverride) {
  if (cfg.PIX_PAYLOAD && (amountOverride === null || amountOverride === undefined)) {
    return cfg.PIX_PAYLOAD;
  }
  const key = formatPixKey(cfg.PIX_CHAVE);
  if (!key) return '';

  const merchantName = sanitizeAscii(cfg.PIX_NOME || 'BOLAO', 25) || 'BOLAO';
  const merchantCity = sanitizeAscii(cfg.PIX_CIDADE || 'BRASIL', 15) || 'BRASIL';
  const rawAmount = amountOverride !== null && amountOverride !== undefined
    ? amountOverride
    : cfg.PIX_VALOR;
  const amountNum = Number(String(rawAmount || '').replace(',', '.'));

  const gui = emvField('00', 'br.gov.bcb.pix');
  const pixKeyField = emvField('01', key);
  const merchantAccountInfo = emvField('26', gui + pixKeyField);

  let body =
    emvField('00', '01') +
    merchantAccountInfo +
    emvField('52', '0000') +
    emvField('53', '986');

  if (!isNaN(amountNum) && amountNum > 0) {
    body += emvField('54', amountNum.toFixed(2));
  }

  body +=
    emvField('58', 'BR') +
    emvField('59', merchantName) +
    emvField('60', merchantCity) +
    emvField('62', emvField('05', 'BOLAO'));

  const withCrcId = body + '6304';
  return withCrcId + crc16Ccitt(withCrcId);
}

function getOrCreateReceiptsFolder() {
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function saveReceiptToDrive(receiptData, playerName) {
  if (!receiptData || !receiptData.base64) {
    return '';
  }

  const allowedMimes = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf'
  ];
  const mimeType = String(receiptData.mimeType || '').toLowerCase();
  if (!allowedMimes.includes(mimeType)) {
    throw new Error('Formato de comprovante inválido. Envie JPG, PNG, WEBP ou PDF.');
  }

  const bytes = Utilities.base64Decode(receiptData.base64);
  if (bytes.length === 0 || bytes.length > MAX_RECEIPT_BYTES) {
    throw new Error('O comprovante deve ter até 5 MB.');
  }

  const safeName = sanitizeAscii(playerName, 30).replace(/\s+/g, '_') || 'Apostador';
  const extMap = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf'
  };
  const ext = extMap[mimeType] || 'bin';
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'America/Sao_Paulo', 'yyyyMMdd_HHmmss');
  const fileName = `Comprovante_${safeName}_${stamp}.${ext}`;

  const folder = getOrCreateReceiptsFolder();
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const file = folder.createFile(blob);
  return file.getUrl();
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function normalizeName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ');
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function maskEmail(email) {
  const clean = normalizeEmail(email);
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '***@***';
  const user = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const visible = user.slice(0, Math.min(2, user.length));
  return `${visible}***@${domain}`;
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 8) return '**-****';
  const ddd = digits.slice(0, 2);
  const last4 = digits.slice(-4);
  const middleStars = '*'.repeat(Math.max(4, digits.length - 6));
  return `(${ddd}) ${middleStars}-${last4}`;
}

function findExistingReceiptByEmail(sheet, emailNorm) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1 || !emailNorm) return '';

  // Colunas: B=Nome (2), C=Email (3), D=Telefone (4), E=Numeros (5), F=Status (6), G=Comprovante (7)
  const rows = sheet.getRange(2, 2, lastRow - 1, 6).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const [, rowEmail, , , , rowComp] = rows[i];
    const compUrl = String(rowComp || '').trim();
    if (compUrl && normalizeEmail(rowEmail) === emailNorm) {
      return compUrl;
    }
  }
  return '';
}

function formatNumbers(nums) {
  return nums
    .map(n => Number(n))
    .sort((a, b) => a - b)
    .map(n => String(n).padStart(2, '0'))
    .join(' - ');
}

function validateSixNumbers(rawNums) {
  if (!Array.isArray(rawNums) || rawNums.length !== NUMBERS_PER_BET) {
    throw new Error(`Cada jogo deve conter exatamente ${NUMBERS_PER_BET} números.`);
  }

  const parsed = rawNums.map(n => Number(n));
  const uniqueSet = new Set();

  for (const num of parsed) {
    if (!Number.isInteger(num) || num < MIN_NUMBER || num > MAX_NUMBER) {
      throw new Error(`Todos os números devem ser inteiros entre ${MIN_NUMBER} e ${MAX_NUMBER}.`);
    }
    if (uniqueSet.has(num)) {
      throw new Error('Não é permitido repetir números no mesmo jogo.');
    }
    uniqueSet.add(num);
  }

  return formatNumbers(Array.from(uniqueSet));
}

function validateBetInput(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Dados inválidos enviados.');
  }

  if (DEADLINE_ISO) {
    const deadline = new Date(DEADLINE_ISO);
    if (!isNaN(deadline.getTime()) && new Date() > deadline) {
      throw new Error('O prazo para envio de jogos do bolão já foi encerrado.');
    }
  }

  const nome = normalizeName(payload.nome);
  if (nome.length < 2) {
    throw new Error('Informe o seu nome completo ou apelido.');
  }
  if (nome.length > 80) {
    throw new Error('O nome deve ter no máximo 80 caracteres.');
  }

  const email = normalizeEmail(payload.email);
  if (!isValidEmail(email)) {
    throw new Error('Informe um endereço de e-mail válido.');
  }

  const telefoneDigits = String(payload.telefone || '').replace(/\D/g, '');
  if (telefoneDigits.length > 0 && (telefoneDigits.length < 10 || telefoneDigits.length > 11)) {
    throw new Error('Se informar telefone, inclua o DDD (10 ou 11 dígitos).');
  }

  let betsList = [];
  if (Array.isArray(payload.jogos) && payload.jogos.length > 0) {
    if (payload.jogos.length > MAX_BETS_PER_BATCH) {
      throw new Error(`Envie no máximo ${MAX_BETS_PER_BATCH} jogos por vez.`);
    }
    betsList = payload.jogos.map(validateSixNumbers);
  } else {
    betsList = [validateSixNumbers(payload.numeros)];
  }

  return {
    nome,
    email,
    telefoneDigits,
    formattedBets: betsList
  };
}

function submitBet(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const clean = validateBetInput(payload);
    const sheet = getOrCreateBetsSheet();

    let receiptUrl = '';
    let reusedExisting = false;

    if (payload.comprovante && payload.comprovante.base64) {
      receiptUrl = saveReceiptToDrive(payload.comprovante, clean.nome);
    } else {
      receiptUrl = findExistingReceiptByEmail(sheet, clean.email);
      reusedExisting = Boolean(receiptUrl);
    }

    const tz = Session.getScriptTimeZone() || 'America/Sao_Paulo';
    const timestampStr = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm:ss');
    const statusText = receiptUrl
      ? (reusedExisting ? 'Comprovante Vinculado' : 'Comprovante Enviado')
      : 'Pendente de Comprovante';

    clean.formattedBets.forEach(formattedNums => {
      sheet.appendRow([
        timestampStr,
        clean.nome,
        clean.email,
        clean.telefoneDigits,
        formattedNums,
        statusText,
        receiptUrl
      ]);
    });

    const count = clean.formattedBets.length;
    let msg = count > 1
      ? `${count} jogos registrados para ${clean.nome}!`
      : `Jogo registrado para ${clean.nome}!`;

    if (receiptUrl && !reusedExisting) {
      msg += ' Comprovante anexado com sucesso.';
    } else if (reusedExisting) {
      msg += ' Comprovante anterior deste e-mail vinculado automaticamente.';
    } else {
      msg += ' Você pode enviar o comprovante depois usando o mesmo e-mail.';
    }

    return {
      ok: true,
      message: msg,
      state: getPortalState()
    };
  } catch (err) {
    return {
      ok: false,
      message: err.message || 'Erro ao registrar o jogo.'
    };
  } finally {
    lock.releaseLock();
  }
}

// Permite enviar o comprovante depois e vincula a TODOS os jogos do mesmo e-mail
function attachReceiptLater(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Dados inválidos.');
    }

    const email = normalizeEmail(payload.email);
    if (!isValidEmail(email)) {
      throw new Error('Informe o mesmo e-mail usado no cadastro dos jogos.');
    }

    if (!payload.comprovante || !payload.comprovante.base64) {
      throw new Error('Selecione o arquivo do comprovante (JPG, PNG, WEBP ou PDF).');
    }

    const sheet = getOrCreateBetsSheet();
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      throw new Error('Nenhum jogo encontrado na planilha.');
    }

    const values = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
    const matchedRows = [];
    let playerName = '';

    for (let i = 0; i < values.length; i++) {
      const [, rowNome, rowEmail] = values[i];
      if (normalizeEmail(rowEmail) === email) {
        matchedRows.push(i + 2); // número real da linha na planilha
        if (!playerName && rowNome) {
          playerName = String(rowNome).trim();
        }
      }
    }

    if (matchedRows.length === 0) {
      throw new Error('Nenhum jogo encontrado para este e-mail. Verifique se digitou o mesmo e-mail usado ao registrar os jogos.');
    }

    const receiptUrl = saveReceiptToDrive(payload.comprovante, playerName || email);

    matchedRows.forEach(rowIdx => {
      sheet.getRange(rowIdx, 6).setValue('Comprovante Enviado');
      sheet.getRange(rowIdx, 7).setValue(receiptUrl);
    });

    return {
      ok: true,
      message: `Comprovante anexado e vinculado a ${matchedRows.length} jogo(s) de ${playerName || email}!`,
      state: getPortalState()
    };
  } catch (err) {
    return {
      ok: false,
      message: err.message || 'Erro ao anexar comprovante.'
    };
  } finally {
    lock.releaseLock();
  }
}

function getPortalState() {
  const cfg = getConfigMap();
  const drawnNumbers = parseDrawnNumbers(cfg.NUMEROS_SORTEADOS);
  const drawnSet = new Set(drawnNumbers);
  const hasDraw = drawnNumbers.length === NUMBERS_PER_BET;

  const unitAmount = Number(String(cfg.PIX_VALOR || '').replace(',', '.'));
  const validUnitAmount = !isNaN(unitAmount) && unitAmount > 0 ? unitAmount : 0;

  const sheet = getOrCreateBetsSheet();
  const lastRow = sheet.getLastRow();

  const summary = {
    totalBets: 0,
    totalPlayers: 0,
    hasDraw,
    drawnFormatted: hasDraw ? formatNumbers(drawnNumbers) : '',
    sena: 0,
    quina: 0,
    quadra: 0,
    tres: 0,
    dois: 0,
    um: 0,
    zero: 0
  };

  // Agrupa por chave (nome normalizado + e-mail normalizado)
  const groupMap = new Map();

  if (lastRow > 1) {
    const values = sheet.getRange(2, 1, lastRow - 1, 7).getValues();

    for (let i = 0; i < values.length; i++) {
      const [dataHora, nome, email, telefone, numeros, status, comprovante] = values[i];
      if (!nome && !numeros) continue;

      summary.totalBets += 1;
      const cleanName = normalizeName(nome) || 'Participante';
      const cleanEmail = normalizeEmail(email);
      const groupKey = `${cleanEmail}::${cleanName.toLowerCase()}`;

      const betNums = parseBetNumbersFormatted(numeros);
      const hits = hasDraw ? betNums.filter(n => drawnSet.has(n)) : [];
      const hitCount = hits.length;

      if (hasDraw) {
        if (hitCount === 6) summary.sena += 1;
        else if (hitCount === 5) summary.quina += 1;
        else if (hitCount === 4) summary.quadra += 1;
        else if (hitCount === 3) summary.tres += 1;
        else if (hitCount === 2) summary.dois += 1;
        else if (hitCount === 1) summary.um += 1;
        else summary.zero += 1;
      }

      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, {
          nome: cleanName,
          emailMascarado: cleanEmail ? maskEmail(cleanEmail) : 'Não informado',
          telefoneMascarado: telefone ? maskPhone(telefone) : '',
          hasReceipt: false,
          ultimaAtualizacao: String(dataHora || ''),
          bestHitCount: 0,
          jogos: []
        });
      }

      const grp = groupMap.get(groupKey);
      if (String(comprovante || '').trim()) {
        grp.hasReceipt = true;
      }
      if (dataHora) {
        grp.ultimaAtualizacao = String(dataHora);
      }
      if (hasDraw && hitCount > grp.bestHitCount) {
        grp.bestHitCount = hitCount;
      }

      grp.jogos.push({
        ordem: i + 1,
        numeros: String(numeros || ''),
        hitNums: hits,
        hitCount: hasDraw ? hitCount : null,
        dataHora: String(dataHora || '')
      });
    }
  }

  const players = Array.from(groupMap.values()).map(p => ({
    ...p,
    totalJogos: p.jogos.length,
    valorTotal: validUnitAmount > 0 ? p.jogos.length * validUnitAmount : 0
  }));

  summary.totalPlayers = players.length;

  return {
    pix: {
      chave: cfg.PIX_CHAVE,
      nome: cfg.PIX_NOME,
      cidade: cfg.PIX_CIDADE,
      valorUnitario: validUnitAmount,
      hasCustomPayload: Boolean(cfg.PIX_PAYLOAD),
      payloadDefault: buildPixPayloadWithAmount(cfg, null)
    },
    summary,
    players: players.reverse()
  };
}