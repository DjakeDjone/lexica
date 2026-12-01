import assert from 'node:assert/strict';
import test from 'node:test';
import { ref } from 'vue';
import { useAiHandler } from '../utils/aiHandler.ts';

test('Lexa keeps sources and streamed text and flags incomplete replies', async t => {
    globalThis.ref = ref; // Nuxt auto-import
    t.after(() => { delete globalThis.ref; });
    const chat = useAiHandler();
    const sources = [{ title: 'Verzeichnisdienste', url: '/ldap' }];
    const requests = [];
    let frames;
    t.mock.method(globalThis, 'fetch', async (_url, init) => {
        requests.push(JSON.parse(init.body));
        assert.equal(init.headers.Accept, 'application/x-ndjson');
        const bytes = new TextEncoder().encode(frames.map(frame => JSON.stringify(frame) + '\n').join(''));
        return new Response(new ReadableStream({
            start(controller) {
                for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
                controller.close();
            },
        }));
    });

    frames = [{ sources }, { content: 'LDAP für ' }, { content: 'Verzeichnisse.' }, { done: true }];
    await chat.askAi('was ist ldap', [], true);
    assert.deepEqual(requests[0].history, []);
    const answer = chat.history.value.at(-1);
    assert.equal(answer.content, 'LDAP für Verzeichnisse.');
    assert.deepEqual(answer.sources, sources);
    assert.equal(chat.status.value.error, null);

    for (const partial of ['', 'LDAP']) {
        frames = [{ sources }, { content: partial }];
        await chat.askAi('Und dann?', []);
        assert.equal(chat.status.value.loading, false);
        assert.match(chat.chats.value[0].messages.at(-1).error, /interrupted/);
        assert.equal(chat.history.value.at(-1).content, partial);
    }
    assert.deepEqual(requests[1].history, [
        { role: 'user', content: 'was ist ldap' },
        { role: 'assistant', content: answer.content },
    ]);

    const longAnswer = 'a'.repeat(1500);
    for (let i = 0; i < 7; i++) chat.history.value.push({ role: 'assistant', content: longAnswer });
    frames = [{ content: 'ok' }, { done: true }];
    await chat.askAi('Continue', []);
    assert.equal(requests.at(-1).history.length, 6);
    assert.ok(requests.at(-1).history.every(msg => msg.content.length === 1000));
    assert.equal(chat.history.value.at(-3).content, longAnswer);
});
