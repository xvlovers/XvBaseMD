import crypto from 'node:crypto';
import { prepareWAMessageMedia, generateWAMessageFromContent, proto, decryptPollVote } from '@whiskeysockets/baileys';
import { runScraper } from '../../src/engines/scraper.js';
import { playInCall } from '../../src/engines/call.js';

const polls = new Map();

function hashOpt(name, sha) {
  return crypto.createHash('sha256')
    .update(crypto.createHash('sha256').update(String(name)).digest('hex') + (sha ? Buffer.from(sha).toString('base64') : ''))
    .digest('hex');
}

async function finishPoll(ctx, pollId) {
  const poll = polls.get(pollId);
  if (!poll) return;
  polls.delete(pollId);
  let winner = poll.options[0];
  let best = -1;
  for (const opt of poll.options) {
    const votes = poll.votes.get(opt.optionHash)?.size || 0;
    if (votes > best) { best = votes; winner = opt; }
  }
  await ctx.sock.sendMessage(poll.jid, { text: `🏆 Voting selesai, pemenang: ${winner.song.title} (${Math.max(best, 0)} suara)\nMemutar di voice chat...` });
  const dl = await runScraper('ytplay.js', ['download', winner.song.videoId]);
  const data = dl.data?.data || dl.data;
  await playInCall({
    sock: ctx.sock,
    jid: poll.jid,
    targetJid: poll.jid,
    isGroup: true,
    filePath: data.filePath,
    title: data.title || winner.song.title,
  });
}

export default {
  name: 'playcallpoll',
  command: ['playcallpoll', 'pcpoll'],
  group: true,
  onMessage: async (ctx) => {
    const update = ctx.m?.message?.pollUpdateMessage;
    if (!update) return;
    const pollId = update.pollCreationMessageKey?.id;
    const poll = polls.get(pollId);
    if (!poll) return;
    try {
      const voterJid = ctx.m.key.participant || ctx.m.key.remoteJid;
      const vote = decryptPollVote(update.vote, {
        pollCreatorJid: ctx.sock.user.id,
        pollMsgId: pollId,
        pollEncKey: poll.secret,
        voterJid,
      });
      for (const set of poll.votes.values()) set.delete(voterJid);
      for (const selected of vote.selectedOptions || []) {
        const hash = Buffer.from(selected).toString('hex');
        if (!poll.votes.has(hash)) poll.votes.set(hash, new Set());
        poll.votes.get(hash).add(voterJid);
      }
    } catch {}
  },
  run: async (ctx) => {
    const query = ctx.args.trim();
    if (!query) return ctx.reply('❌ Usage: .playcallpoll <query>');
    const res = await runScraper('ytplay.js', ['search', query]);
    const data = res.data?.data || res.data;
    const songs = (data?.results || []).slice(0, 4);
    if (songs.length < 2) return ctx.reply('❌ Hasil kurang dari 2 lagu.');
    const secret = crypto.randomBytes(32);
    const options = await Promise.all(songs.map(async (song) => {
      const name = String(song.title).slice(0, 80);
      const { imageMessage } = await prepareWAMessageMedia(
        { image: { url: song.thumbnail } },
        { upload: ctx.sock.waUploadToServer },
      );
      return { name, song, imageMessage, optionHash: hashOpt(name, imageMessage.fileSha256) };
    }));
    const parent = generateWAMessageFromContent(ctx.jid, {
      pollCreationMessageV3: {
        name: `🎵 Vote lagu: ${query} (30 detik)`,
        selectableOptionsCount: 1,
        options: options.map(({ name, optionHash }) => ({ optionName: name, optionHash })),
        pollContentType: proto.Message.PollContentType.IMAGE,
      },
      messageContextInfo: { messageSecret: secret },
    }, {});
    await ctx.sock.relayMessage(ctx.jid, parent.message, {
      messageId: parent.key.id,
      additionalNodes: [{ tag: 'meta', attrs: { polltype: 'creation', contenttype: 'image' } }],
    });
    for (const { imageMessage } of options) {
      const child = proto.Message.create({
        messageContextInfo: {
          messageAssociation: {
            parentMessageKey: parent.key,
            associationType: proto.MessageAssociation.AssociationType.MEDIA_POLL,
          },
        },
        pollCreationOptionImageMessage: { message: { imageMessage } },
      });
      await ctx.sock.relayMessage(ctx.jid, child, {
        messageId: crypto.randomUUID(),
        additionalNodes: [{ tag: 'meta', attrs: { message_association_type: 'media_poll' } }],
      });
    }
    polls.set(parent.key.id, { jid: ctx.jid, secret, options, votes: new Map() });
    setTimeout(() => finishPoll(ctx, parent.key.id).catch((err) => console.error('[PCPOLL]', err.message)), 30_000).unref?.();
  },
};
