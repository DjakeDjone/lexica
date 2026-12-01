import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Section } from '../server/utils/search.ts';
import { embeddingInput, embeddingModel, type SectionEmbeddings } from '../server/utils/embedding-input.ts';

export async function buildEmbeddings(sections: Section[], root: string) {
    const file = join(root, 'server/assets/embeddings.json');
    let cached: SectionEmbeddings | undefined;
    try {
        cached = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (cached?.model === embeddingModel && cached.rows.length === sections.length &&
        sections.every((s, i) => cached.rows[i]?.id === s.id.replace(/^\//, '') && cached.rows[i]?.input === embeddingInput(s))) return;

    const vectors = new Map<string, string>();
    if (cached?.model === embeddingModel) {
        for (const row of cached.rows) vectors.set(row.input, row.vector);
    }

    const inputs = sections.map(embeddingInput);
    const missing = [...new Set(inputs)].filter(input => !vectors.has(input));
    if (missing.length) {
        const { pipeline } = await import('@xenova/transformers');
        const embed = await pipeline('feature-extraction', embeddingModel, {
            cache_dir: join(root, 'node_modules/.cache/transformers'),
        });
        // Similar lengths in each batch reduce tokenizer padding.
        missing.sort((a, b) => a.length - b.length);
        try {
            for (let i = 0; i < missing.length; i += 16) {
                const batch = missing.slice(i, i + 16);
                const result = await embed(batch, { pooling: 'mean', normalize: true });
                const values = result.data as Float32Array;
                const width = result.dims[1]!;
                batch.forEach((input, index) => {
                    const data = values.subarray(index * width, (index + 1) * width);
                    vectors.set(input, Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64'));
                });
            }
        } finally {
            await embed.dispose();
        }
    }

    const rows = sections.map((section, i) => ({
        id: section.id.replace(/^\//, ''), input: inputs[i]!, vector: vectors.get(inputs[i]!)!,
    }));
    const tmp = file + '.' + process.pid + '.tmp';
    await writeFile(tmp, JSON.stringify({ model: embeddingModel, rows }, null, 2) + '\n');
    await rename(tmp, file);
}
