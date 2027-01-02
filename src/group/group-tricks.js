import { delay } from '../utils/helper.js';

const EDIT_TYPE = 14;
const REVOKE_TYPE = 0;

async function createTempGroupStatus(sock, chatId, useV2) {
  if (useV2) {
    return sock.relayMessage(chatId, {
      groupStatusMessageV2: {
        message: {
          extendedTextMessage: {
            text: '',
            contextInfo: { isGroupStatus: true },
          },
        },
      },
    }, {});
  }
  return sock.relayMessage(chatId, {
    extendedTextMessage: {
      text: '',
      contextInfo: { isGroupStatus: true },
    },
  }, {});
}

async function cleanupTemp(sock, chatId, ...ids) {
  const list = ids.filter(Boolean);
  await Promise.allSettled(
    list.map((id) =>
      sock.sendMessage(chatId, {
        delete: { remoteJid: chatId, id, fromMe: true },
      }).catch(() => {}),
    ),
  );
}

export async function deleteAsBot(sock, chatId, targetId) {
  let tempId = null;
  let tempId2 = null;
  try {
    tempId = await createTempGroupStatus(sock, chatId, true);
    tempId2 = await sock.relayMessage(chatId, {
      protocolMessage: {
        key: { jid: chatId, fromMe: true, id: tempId },
        type: EDIT_TYPE,
        editedMessage: {
          extendedTextMessage: {
            text: '\0',
            contextInfo: { isGroupStatus: false },
          },
        },
      },
    }, { messageId: targetId });

    await delay(120);
    await cleanupTemp(sock, chatId, tempId, tempId2);
    console.log('[deleteAsBot] ok:', targetId);
    return true;
  } catch (err) {
    console.error('[deleteAsBot] err:', err.message || err);
    await cleanupTemp(sock, chatId, tempId, tempId2);
    return false;
  }
}

export async function editAsBot(sock, chatId, targetId, text) {
  let tempId = null;
  let tempId2 = null;
  try {
    tempId = await createTempGroupStatus(sock, chatId, false);
    tempId2 = await sock.relayMessage(chatId, {
      protocolMessage: {
        key: { jid: chatId, fromMe: true, id: tempId },
        type: EDIT_TYPE,
        editedMessage: {
          extendedTextMessage: {
            text: String(text),
            contextInfo: { isGroupStatus: false },
          },
        },
      },
    }, { messageId: targetId });

    await delay(120);
    await cleanupTemp(sock, chatId, tempId, tempId2);
    console.log('[editAsBot] ok:', targetId);
    return true;
  } catch (err) {
    console.error('[editAsBot] err:', err.message || err);
    await cleanupTemp(sock, chatId, tempId, tempId2);
    return false;
  }
}

export async function revokeAsBot(sock, chatId, targetId) {
  let tempId = null;
  let tempId2 = null;
  try {
    tempId = await createTempGroupStatus(sock, chatId, true);
    tempId2 = await sock.relayMessage(chatId, {
      protocolMessage: {
        key: { jid: chatId, fromMe: true, id: tempId },
        type: REVOKE_TYPE,
      },
    }, { messageId: targetId });

    await delay(120);
    await cleanupTemp(sock, chatId, tempId, tempId2);
    console.log('[revokeAsBot] ok:', targetId);
    return true;
  } catch (err) {
    console.error('[revokeAsBot] err:', err.message || err);
    await cleanupTemp(sock, chatId, tempId, tempId2);
    return false;
  }
}