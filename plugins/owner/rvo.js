import { extractViewOnce } from '../../src/media/media.js';
import { downloadMedia, findFileSha256 } from '../../src/media/download.js';
import { lookupRvoById, lookupRvoBySha } from '../../src/media/rvo-hook.js';
import { getContextInfo } from '../../src/identity/identity.js';
import { msg, KIND_LABEL } from '../../src/ui/ui.js';

async function sendExtracted(sock, jid, extracted, buffer, quoted) {
  const opts = { quoted };
  const label = KIND_LABEL[extracted.kind] || extracted.kind;
  const caption = extracted.caption
    ? `${label}\n\n${extracted.caption}`
    : label;

  if (extracted.kind === 'image') {
    await sock.sendMessage(jid, { image: buffer, caption }, opts);
  } else if (extracted.kind === 'video') {
    await sock.sendMessage(jid, {
      video: buffer, caption, mimetype: extracted.mime,
    }, opts);
  } else if (extracted.kind === 'audio') {
    await sock.sendMessage(jid, {
      audio: buffer, mimetype: extracted.mime, ptt: extracted.ptt,
    }, opts);
    if (caption) await sock.sendMessage(jid, { text: caption }, opts);
  }
}

export default {
  name: 'rvo',
  command: ['rvo', 'rvov2', 'rvoowner'],
  run: async (ctx) => {
    const ci = getContextInfo(ctx.m);
    if (!ci?.quotedMessage) return ctx.reply(msg.rvoUsage);

    let original = ctx.store?.get(ctx.jid, ci.stanzaId) || null;

    if (!original?.message) {
      const rec = lookupRvoById(ci.stanzaId);
      if (rec?.message) original = { message: rec.message, key: rec.key };
    }

    if (!original?.message) {
      const sha = findFileSha256(ci.quotedMessage);
      if (sha) {
        const rec = lookupRvoBySha(sha);
        if (rec?.message) original = { message: rec.message, key: rec.key };
      }
    }

    let sourceMsg = null;
    let extracted = null;

    if (original?.message) {
      const fromOrig = extractViewOnce(original.message, ctx.config.maxMediaBytes);
      if (fromOrig.ok) {
        sourceMsg = original;
        extracted = fromOrig;
      }
    }

    if (!extracted) {
      const fromQuote = extractViewOnce(ci.quotedMessage, ctx.config.maxMediaBytes);
      if (!fromQuote.ok) return ctx.reply(`❌ ${fromQuote.message}`);
      extracted = fromQuote;
      sourceMsg = {
        key: {
          remoteJid: ctx.jid,
          id: ci.stanzaId || ctx.m.key.id,
          fromMe: false,
          participant: ci.participant,
        },
        message: ci.quotedMessage,
      };
    }

    if (extracted.kind === 'text') {
      const text = extracted.caption || '(kosong)';
      await ctx.sock.sendMessage(ctx.jid, { text }, { quoted: ctx.m });
      return;
    }

    let buffer = null;
    let lastError = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        buffer = await downloadMedia(extracted);
      } catch (err) {
        lastError = err;
        buffer = null;
      }
      if (buffer && buffer.length > 0) break;

      if (attempt === 0 && typeof ctx.sock.updateMediaMessage === 'function') {
        try {
          const refreshed = await ctx.sock.updateMediaMessage(sourceMsg);
          const reExtracted = extractViewOnce(refreshed?.message, ctx.config.maxMediaBytes);
          if (refreshed?.message && reExtracted.ok) {
            sourceMsg = refreshed;
            extracted = reExtracted;
            continue;
          }
        } catch (err) {
          lastError = lastError || err;
        }
      }
      break;
    }

    if (!buffer || buffer.length === 0) {
      const status = lastError?.output?.statusCode ?? lastError?.status;
      if (status === 404 || status === 410) return ctx.reply(msg.rvoExpired);
      return ctx.reply(lastError ? msg.rvoFail : msg.rvoEmpty);
    }

    await sendExtracted(ctx.sock, ctx.jid, extracted, buffer, ctx.m);
  },
};