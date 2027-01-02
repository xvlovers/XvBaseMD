import { getContextInfo } from '../../src/identity/identity.js';

const CHANNEL_LINK_RE = /whatsapp\.com\/channel\/([A-Za-z0-9]+)/i;

function extractInviteCode(input) {
  if (!input) return null;
  const trimmed = input.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    const m = trimmed.match(CHANNEL_LINK_RE);
    return m ? m[1] : null;
  }
  if (/^[A-Za-z0-9]{10,}$/.test(trimmed)) return trimmed;
  return null;
}

function channelJidFromReply(ctx) {
  const jid = ctx.m?.key?.remoteJid || '';
  if (jid.endsWith('@newsletter')) return jid;

  const ci = getContextInfo(ctx.m);
  if (!ci) return null;
  for (const field of ['remoteJid', 'participant']) {
    const v = ci[field];
    if (typeof v === 'string' && v.endsWith('@newsletter')) return v;
  }
  return null;
}

function buildMetadataCaption(meta, jid) {
  const name = meta?.name || meta?.thread_metadata?.name?.text || meta?.thread_metadata?.name || 'Channel';
  const desc = meta?.description || meta?.thread_metadata?.description?.text || '';
  const subs = meta?.subscribers != null ? Number(meta.subscribers) : null;

  const lines = [`📢 *${name}*`];
  if (desc) lines.push('', String(desc).slice(0, 200));
  if (subs != null) lines.push('', `👥 ${subs.toLocaleString('id-ID')} subscriber`);
  lines.push('', '🆔 `' + jid + '`');
  lines.push('', 'Tekan tombol di bawah untuk menyalin ID channel.');
  return lines.join('\n');
}

async function sendCopyButton(ctx, jid, meta) {
  const caption = buildMetadataCaption(meta, jid);
  await ctx.sock.sendMessage(ctx.jid, {
    interactive: {
      body: caption,
      footer: `© ${ctx.config.botName}`,
      nativeFlow: {
        buttons: [
          {
            type: 'cta_copy',
            text: 'Salin ID Channel',
            code: jid,
          },
          {
            type: 'quick_reply',
            text: 'Done',
            id: 'idch_done',
          },
        ],
      },
    },
  }, { quoted: ctx.m });
}

export default {
  name: 'idch',
  command: ['idch', 'cekidch'],
  run: async (ctx) => {
    const input = ctx.args.trim();
    const replyJid = channelJidFromReply(ctx);

    if (!input && replyJid) {
      try {
        const meta = await ctx.sock.newsletterMetadata('jid', replyJid);
        if (!meta) return ctx.reply('❌ Metadata channel tidak ditemukan.');
        await sendCopyButton(ctx, replyJid, meta);
        return;
      } catch (err) {
        console.error('[IDCH] metadata jid err:', err.message || err);
        return ctx.reply(`❌ Gagal ambil metadata: ${err.message || err}`);
      }
    }

    if (!input) {
      return ctx.reply(
        '❌ *Usage:*\n' +
        '.idch <link channel | kode undangan>\n' +
        'Atau reply pesan dari channel.\n\n' +
        'Contoh:\n' +
        '.idch https://whatsapp.com/channel/0029Vb...\n' +
        '.idch 0029Vb...'
      );
    }

    const code = extractInviteCode(input);
    if (!code) {
      return ctx.reply('❌ Link/kode tidak valid. Format: https://whatsapp.com/channel/<kode>');
    }

    try {
      const meta = await ctx.sock.newsletterMetadata('invite', code);
      if (!meta || !meta.id) {
        return ctx.reply('❌ Channel tidak ditemukan. Pastikan link/kode benar dan channel publik.');
      }
      await sendCopyButton(ctx, meta.id, meta);
    } catch (err) {
      console.error('[IDCH] invite err:', err.message || err);
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};