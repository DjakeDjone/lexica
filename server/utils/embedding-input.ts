import type { Section } from './search';

export const embeddingModel = 'Xenova/all-MiniLM-L6-v2';

export function embeddingInput(section: Pick<Section, 'title' | 'content'>) {
    return (section.title + ' ' + section.content).trim().slice(0, 1000);
}

export type SectionEmbeddings = {
    model: string;
    rows: { id: string; input: string; vector: string }[];
};
