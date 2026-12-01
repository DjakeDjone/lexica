import type { H3Event } from 'h3';
import { createSearchIndex, type Section, type SearchIndex } from './search';

let index: Promise<SearchIndex> | undefined;
let devSnapshot: string | undefined;

export async function readDocSections(event: H3Event) {
    const sections = await queryCollectionSearchSections(event, 'docs', { ignoredTags: ['style', 'script'] });
    for (const section of sections) {
        section.title ||= section.titles.filter(Boolean).at(-1) || section.id.split('#')[0]?.split('/').pop() || section.id;
    }
    return sections;
}

async function loadSections(event: H3Event, rebuild: boolean) {
    if (!rebuild) {
        const sections = await useStorage('lexica-search').getItem<Section[]>('sections.json');
        if (sections) return sections;
    }
    return readDocSections(event);
}

export async function getSearchIndex(event: H3Event, rebuild = false) {
    if (import.meta.dev) {
        const sections = await readDocSections(event);
        const snapshot = JSON.stringify(sections);
        if (!index || rebuild || devSnapshot !== snapshot) {
            index = Promise.resolve(createSearchIndex(sections));
            devSnapshot = snapshot;
        }
    } else if (!index || rebuild) {
        const pending = loadSections(event, rebuild).then(createSearchIndex);
        index = pending;
        pending.catch(() => { if (index === pending) index = undefined; });
    }
    return index!;
}
