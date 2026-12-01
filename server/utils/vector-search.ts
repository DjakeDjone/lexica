import { embeddingInput, embeddingModel, type SectionEmbeddings } from './embedding-input';
import type { SearchIndex, SearchResult } from './search';

async function loadVectors(index: SearchIndex) {
    const data = await useStorage('assets:server').getItem<SectionEmbeddings>('embeddings.json');
    if (data?.model !== embeddingModel) return [];
    const sections = new Map(index.map(({ result }) => [result.id, result]));
    return data.rows.flatMap(row => {
        const section = sections.get(row.id);
        if (!section || embeddingInput(section) !== row.input) return [];
        const bytes = Buffer.from(row.vector, 'base64');
        return [{ section, vector: new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4) }];
    });
}

const stores = new WeakMap<SearchIndex, ReturnType<typeof loadVectors>>();
async function loadExtractor() {
    const { pipeline } = await import('@xenova/transformers');
    return pipeline('feature-extraction', embeddingModel, {
        cache_dir: import.meta.dev ? 'node_modules/.cache/transformers' : '/tmp/.cache',
    });
}
let extractor: ReturnType<typeof loadExtractor> | undefined;

export async function searchVectors(query: string, index: SearchIndex): Promise<SearchResult[]> {
    let store = stores.get(index);
    if (!store) {
        store = loadVectors(index);
        stores.set(index, store);
        store.catch(() => stores.delete(index));
    }
    const rows = await store;
    if (!rows.length) return [];
    extractor ??= loadExtractor().catch(error => {
        extractor = undefined;
        throw error;
    });
    const output = await (await extractor)(query, { pooling: 'mean', normalize: true });
    const queryVector = output.data as Float32Array;
    const matches = [];
    for (const { section, vector } of rows) {
        // Both vectors are normalized, so their dot product is cosine similarity.
        let score = 0;
        for (let i = 0; i < vector.length; i++) score += vector[i]! * queryVector[i]!;
        if (score >= 0.45 && section.content.trim()) matches.push({ section, score });
    }
    return matches.sort((a, b) => b.score - a.score).slice(0, 10)
        .map(({ section, score }) => ({ ...section, score }));
}
