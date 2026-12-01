// Run with Node 24 and a built Vercel output directory. Model traffic stays on loopback.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const cases = [
    { question: 'Was ist LDAP?', queries: ['ldap', 'lightweight directory access protocol', 'verzeichnisdienst'], evidence: /lightweight directory access protocol/i },
    { question: 'What is DNS?', queries: ['dns', 'domain name system', 'namensauflösung'], evidence: /domain name system/i },
    { question: 'How do I view Docker Compose logs?', queries: ['docker compose logs', 'docker-compose logs', 'logs anzeigen'], evidence: /docker[- ]compose logs/i },
    { question: 'Und wie verfolge ich sie live?', queries: ['docker-compose logs -f', 'docker logs folgen'], evidence: /docker[- ]compose logs -f/i,
        history: [{ role: 'user', content: 'Wie zeige ich Docker Compose Logs an?' }, { role: 'assistant', content: 'Mit docker-compose logs.' }] },
    { question: 'Was ist eine Anapher?', queries: ['anapher', 'anaphora', 'rhetorische stilmittel'], evidence: /gleicher Vers oder Satzanfang/i },
    { question: 'What does FIFO evict from a database buffer?', queries: ['fifo database buffer', 'first in first out', 'älteste page'], evidence: /FIFO.{0,70}(?:älterste|älteste|oldest)/is },
    { question: 'What is the melting point of unobtainium ZXQ993?', queries: ['unobtainium ZXQ993', 'schmelzpunkt unobtainium'] },
];

async function listen(server) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port;
}

let sample, calls, context;
const provider = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    calls++;
    if (!body.stream) {
        const rewriteOnly = body.messages[0].content.includes('rephrases user questions');
        const content = rewriteOnly ? sample.queries[0] : JSON.stringify(sample.queries);
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message: { content } }] }));
        return;
    }
    context = body.messages.at(-1).content.split('Context:').pop().split('Question:')[0].trim();
    res.setHeader('content-type', 'text/event-stream');
    const answer = { choices: [{ delta: { content: 'fixture' }, finish_reason: 'stop' }] };
    res.end('data: ' + JSON.stringify(answer) + '\n\ndata: [DONE]\n\n');
});

let app;
try {
    process.env.GROQ_BASE_URL = await listen(provider);
    process.env.NUXT_GROQ_API_KEY = 'fixture';
    const root = process.argv[2] ?? '.vercel/output';
    const handlerPath = resolve(root, 'functions/__fallback.func/index.mjs');
    const { default: handler } = await import(pathToFileURL(handlerPath));
    app = createServer(handler);
    const origin = await listen(app);
    for (const pass of ['first', 'warm']) {
        for (sample of cases) {
            calls = 0;
            context = '';
            const start = performance.now();
            const response = await fetch(origin + '/api/ai', {
                method: 'POST',
                headers: { Accept: 'application/x-ndjson', 'Content-Type': 'application/json' },
                body: JSON.stringify({ question: sample.question, history: sample.history ?? [], useTools: true }),
            });
            assert.equal(response.status, 200);
            let frames = '';
            let firstTokenMs;
            for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
                frames += chunk;
                if (firstTokenMs === undefined && frames.includes('"content":')) firstTokenMs = Math.round(performance.now() - start);
            }
            const events = frames.trim().split('\n').map(line => JSON.parse(line));
            assert.equal(events.at(-1).done, true);
            const passages = context.split(/(?:^|\n)Title: /).slice(1, 4);
            const sources = events[0].sources.length;
            const hit = sample.evidence ? passages.some(p => sample.evidence.test(p.split('\nURL:')[0])) : sources === 0;
            console.log(JSON.stringify({ pass, question: sample.question, calls, firstTokenMs, contextChars: context.length, sources, hit }));
        }
    }
} finally {
    for (const server of [app, provider]) {
        server?.closeAllConnections();
        server?.close();
    }
}
