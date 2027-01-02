export const DEFAULT_VCARD_NAME = 'Meta AI';
export const DEFAULT_VCARD =
  'BEGIN:VCARD\n' +
  'VERSION:3.0\n' +
  'FN:Meta AI\n' +
  'ORG:Meta AI;\n' +
  'TEL;type=CELL;waid=13135550002:+1 313 555 0002\n' +
  'END:VCARD';

export function buildVCardContext(m, mentions) {
  const ci = {
    stanzaId: m?.key?.id || '0',
    participant: '0@s.whatsapp.net',
    remoteJid: 'status@broadcast',
    quotedMessage: {
      contactMessage: {
        displayName: DEFAULT_VCARD_NAME,
        vcard: DEFAULT_VCARD,
      },
    },
  };
  if (mentions?.length) ci.mentionedJid = mentions;
  return ci;
}

export function buildVCardReply(sock, jid, text, m, opts = {}) {
  const vcard = opts.vcard || DEFAULT_VCARD;
  const displayName = opts.displayName || DEFAULT_VCARD_NAME;
  const afterRead = Number(opts.afterRead) || 0;

  const contextInfo = {
    stanzaId: m?.key?.id || '0',
    participant: '0@s.whatsapp.net',
    remoteJid: 'status@broadcast',
    quotedMessage: {
      contactMessage: { displayName, vcard },
    },
  };

  const extendedText = {
    text: String(text),
    contextInfo,
  };

  if (afterRead > 0) {
    extendedText.previewType = 0;
    extendedText.inviteLinkGroupTypeV2 = 0;
    contextInfo.expiration = 0;
    contextInfo.ephemeralSettingTimestamp = Date.now();
    contextInfo.disappearingMode = { initiator: 0, trigger: 1 };
    contextInfo.afterReadDuration = afterRead;
  }

  return sock.relayMessage(jid, { extendedTextMessage: extendedText }, {});
}

export function replyVcard(sock, jid, text, m, opts) {
  return buildVCardReply(sock, jid, text, m, opts);
}

export function replyPlain(sock, jid, text, m) {
  return sock.sendMessage(jid, { text: String(text) }, { quoted: m });
}

export default { buildVCardContext, buildVCardReply, replyVcard, replyPlain, DEFAULT_VCARD, DEFAULT_VCARD_NAME };