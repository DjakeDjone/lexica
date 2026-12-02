import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ref } from 'vue';
import { useAiHandler } from '../utils/aiHandler.ts';
import { suggestions } from '../utils/lexaSuggestions.ts';

const evidence = new Map([
    ['What is TCP?', [/Transmission Control Protocol/, /Verbindungsorientiert/]],
    ['Explain the difference between HTTP and HTTPS', [/80: HTTP\b/, /443: HTTPS/, /Verschlüsselung/]],
    ['Explain the 3-Schema database architecture', [/Externe Schemata/, /Konzeptionelles Schema/, /Interne Schema/]],
    ['Who was Ursula Poznanski?', [/Ursula Poznanski/, /Erebos/]],
    ['How does a detective story fit into crime fiction?', [/Detektivgeschichte ist ein Subgenre des Krimis/]],
    ['What are rhetorical devices?', [/Metapher/, /Personifikation/]],
    ['How do I install software on Garuda Linux?', [/pacman -S <package>/]],
    ['How do I install python on NixOS?', [/pkgs\.python312/, /conda create/]],
    ['How do I install the fish shell on Ubuntu?', [/apt install fish/]],
]);

for (const [category, topics] of Object.entries(suggestions)) {
    test(`${category} chat and quiz starters have supporting passages in the library`, async t => {
        // Supply the same Vue auto-import Nuxt provides when mounting the composer.
        globalThis.ref = ref;
        t.after(() => { delete globalThis.ref; });
        const chat = useAiHandler();
        let request;
        t.mock.method(globalThis, 'fetch', async (_url, init) => {
            request = JSON.parse(init.body);
            if (request.action === 'generate_test') return Response.json({ test: [], relevantSections: [] });
            return new Response('{"content":"ok"}\n{"done":true}\n');
        });
        for (const topic of topics) {
            for (const prompt of [topic.rag, topic.test].filter(Boolean)) {
                await t.test(prompt, async () => {
                    const action = prompt === topic.test ? 'generate_test' : 'chat';
                    await chat.askAi(prompt, topic.sources.map(source => ({ id: source.path })), true, undefined, action);
                    assert.equal(chat.status.value.error, null);
                    assert.equal(chat.history.value.at(-2).content, prompt);
                    assert.equal(request.question, prompt);
                    assert.equal(request.action, action);
                    assert.equal(request.withoutContext, false);
                    const passages = await Promise.all(request.context.map(path =>
                        readFile(new URL(`../content${path}.md`, import.meta.url), 'utf8')));
                    const patterns = evidence.get(topic.rag);
                    assert.ok(patterns, `Missing evidence check for ${topic.rag}`);
                    for (const pattern of patterns) assert.match(passages.join('\n'), pattern);
                });
            }
        }
    });
}
