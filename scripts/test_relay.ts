import assert from 'node:assert/strict';
import { CLASSIC_ENVELOPES } from '../src/data/wordPools';
import { P2PMessage, RemoteRoomClient } from '../src/net/p2p';

async function waitFor(cond: () => boolean, label: string, timeoutMs = 12000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timeout waiting for: ${label}`);
    }
    await new Promise((r) => setTimeout(r, 120));
  }
}

async function main() {
  const host = new RemoteRoomClient();
  const guest = new RemoteRoomClient();

  const hostInbox: P2PMessage[] = [];
  const guestInbox: P2PMessage[] = [];

  host.onMessage((m) => hostInbox.push(m));
  guest.onMessage((m) => guestInbox.push(m));

  try {
    console.log('1. Host creating room on ntfy.sh...');
    const code = await host.createHostRoom('방장준호', 'classic', CLASSIC_ENVELOPES);
    assert.match(code, /^\d{4}$/);
    console.log('   Room code:', code);

    // Simulate Host briefly switching to KakaoTalk to share link
    await new Promise((r) => setTimeout(r, 1200));

    console.log('2. Guest joining room via 4-digit code...');
    const info = await guest.joinRoom(code, '친구도전자');
    assert.equal(info.hostName, '방장준호');
    assert.equal(info.mode, 'classic');
    assert.equal(info.envelopes.length, 6);

    await waitFor(() => hostInbox.some((m) => m.type === 'HELLO'), 'Host HELLO');
    const hello = hostInbox.find((m) => m.type === 'HELLO');
    assert.equal(hello?.name, '친구도전자');
    console.log('   Host received HELLO from:', hello?.name);

    console.log('3. Exchanging ENVELOPE_PICK, HINT_SENT, GUESS_SUBMIT, GUESS_RESULT...');
    host.send({ type: 'ENVELOPE_PICK', envelopeId: 'env-1' });
    await waitFor(
      () => guestInbox.some((m) => m.type === 'ENVELOPE_PICK'),
      'Guest ENVELOPE_PICK'
    );

    host.send({ type: 'HINT_SENT', word: '강풍', similarity: 99.6 });
    await waitFor(() => guestInbox.some((m) => m.type === 'HINT_SENT'), 'Guest HINT_SENT');
    const hint = guestInbox.find((m) => m.type === 'HINT_SENT');
    assert.equal(hint?.word, '강풍');
    assert.equal(hint?.similarity, 99.6);

    guest.send({ type: 'GUESS_SUBMIT', guesses: ['태풍'], useChance: false });
    await waitFor(() => hostInbox.some((m) => m.type === 'GUESS_SUBMIT'), 'Host GUESS_SUBMIT');

    host.send({
      type: 'GUESS_RESULT',
      results: [{ word: '태풍', similarity: 100.0, correct: true }],
      useChance: false,
      hiddenWordReveal: '태풍',
    });
    await waitFor(() => guestInbox.some((m) => m.type === 'GUESS_RESULT'), 'Guest GUESS_RESULT');
    const res = guestInbox.find((m) => m.type === 'GUESS_RESULT');
    assert.equal(res?.hiddenWordReveal, '태풍');

    console.log('ALL LIVE RELAY E2E TESTS PASSED!');
  } finally {
    host.destroy();
    guest.destroy();
  }
}

main().catch((err) => {
  console.error('Relay test failed:', err);
  process.exit(1);
});
