export type SearchResult = {
    id: string;
    title: string;
    tag?: string;
    titles: string[];
    level: number;
    description: string;
    content?: string;
    contentRaw?: string;
    score: number;
    url: string;
};

export type Section = {
    id: string;
    title: string;
    titles: string[];
    level: number;
    content: string;
};

export type SearchResultFolder = {
    id: string;
    title: string;
    url: string;
    children: SearchResultFolder[];
};

export type SearchResultsResponse = {
    results: SearchResult[];
    folders: SearchResultFolder[];
    total: number;
    page: number;
    pageSize: number;
};

export const extraPages = [
    {
        id: 'lexa',
        titles: ['Lexa'],
        title: 'Lexa',
        description: 'Chat with Lexa, your AI assistant for all things Lexica.',
        content: 'Chat with Lexa, your AI assistant for all things Lexica.',
        level: 1,
        url: '/lexa',
    }
];

export const getContentFromRaw = (raw: string): string => {
    return raw; // Placeholder
};


const tokenize = (text: string): string[] => text.match(/[\p{L}\p{N}_-]+/gu) ?? [];

export function createSearchIndex(sections: Section[]) {
    const pages = extraPages.filter(page => !sections.some(section => section.id === page.id));
    return [...sections, ...pages].flatMap(section => {
        const id = section.id.replace(/^\//, '');
        const title = section.title || section.titles.at(-1);
        if (!id || !title) return [];

        const titles = section.titles.at(-1) === title ? section.titles : [...section.titles, title];
        const normalizedTitles = titles.map(title => title.toLowerCase());
        const normalizedTitleText = normalizedTitles.join(' ');
        const normalizedContent = section.content.toLowerCase();
        return [{
            result: {
                id, title, titles, level: section.level,
                tag: titles.at(-2),
                description: section.content.length > 200 ? section.content.substring(0, 197) + '...' : section.content,
                content: section.content,
                url: `/docs/${id}`,
            },
            normalizedTitles, normalizedTitleText, normalizedContent,
            titleTokens: new Set(tokenize(normalizedTitleText)),
            contentTokens: new Set(tokenize(normalizedContent)),
        }];
    });
}

export type SearchIndex = ReturnType<typeof createSearchIndex>;

const scoreSection = (sectionData: SearchIndex[number], normalizedQuery: string, words: string[]): number => {
    const section = sectionData.result;
    let score = 0;
    let hasAnyMatch = false;

    words.forEach(word => {
        let wordScore = 0;
        let foundMatch = false;

        // Fast exact token match in titles
        if (sectionData.titleTokens.has(word)) {
            wordScore += 20; // High boost for exact word match in title
            foundMatch = true;
        } else {
            // Substring match in titles
            const partialTitleMatch = sectionData.normalizedTitles.some(title => title.includes(word));
            if (partialTitleMatch) {
                wordScore += 8;
                foundMatch = true;
            }
        }

        // Content fallback after title checks
        if (!foundMatch && sectionData.normalizedContent) {
            if (sectionData.contentTokens.has(word)) {
                wordScore += 10; // Good boost for exact word match in content
                foundMatch = true;
            } else if (sectionData.normalizedContent.includes(word)) {
                wordScore += 4;
                foundMatch = true;
            }
        }

        if (foundMatch) {
            hasAnyMatch = true;
        }

        score += wordScore;
    });

    if (sectionData.normalizedTitleText.includes(normalizedQuery)) {
        score += 10;
        hasAnyMatch = true;
    } else if (sectionData.normalizedContent.includes(normalizedQuery)) {
        score += 4;
        hasAnyMatch = true;
    }

    // reward stable path-like IDs
    if (section.id && !section.id.includes(' ')) {
        score += 2;
    }

    // Only filter out if no matches found at all
    if (!hasAnyMatch || score < 1) {
        return 0;
    }

    // Boost score for matches in higher-level sections
    score += Math.max(0, 10 - section.level * 3); // Higher level (lower number) gets more points

    return score;
};

export const processSearchResults = (index: SearchIndex, query: string): SearchResult[] => {
    const normalizedQuery = query.trim().toLowerCase();
    const words = tokenize(normalizedQuery);
    if (!words.length) return [];

    const results: SearchResult[] = [];
    const highestByTitle = new Map<string, number>();
    for (const section of index) {
        const score = scoreSection(section, normalizedQuery, words);
        if (!score) continue;
        const group = section.result.tag ?? section.result.title;
        highestByTitle.set(group, Math.max(highestByTitle.get(group) ?? 0, score));
        results.push({ ...section.result, score });
    }

    for (const result of results) {
        if (result.score < highestByTitle.get(result.tag ?? result.title)!) result.score -= 5;
    }
    return results.sort((a, b) => b.score - a.score);
};

export const buildFolders = (results: SearchResult[]): SearchResultFolder[] => {
    const folders: SearchResultFolder[] = [];
    results.forEach(result => {
        let currentLevel = folders;
        result.titles.forEach((title, index) => {
            let folder = currentLevel.find(f => f.title === title || f.title.includes(title));
            if (!folder) {
                folder = {
                    id: `${result.id}-level-${index}`,
                    title,
                    url: index === result.titles.length - 1 ? result.url : '',
                    children: []
                };
                currentLevel.push(folder);
            }
            currentLevel = folder.children;
        });
    });

    // sort folders alphabetically
    const sortFolders = (folders: SearchResultFolder[]) => {
        folders.sort((a, b) => a.title.localeCompare(b.title));
        folders.forEach(folder => sortFolders(folder.children));
    };
    sortFolders(folders);

    return folders;
};

import type { H3Event } from "h3";

export const openLink = async (link: string, event: H3Event): Promise<SearchResult | null> => {
    // remove '/docs/' from the link if it exists
    if (link.startsWith('/docs/')) {
        link = link.substring(6);
    } else if (link.startsWith('docs/')) {
        link = link.substring(5);
    }
    // add '/' to the start of the link if it doesn't exist
    if (!link.startsWith('/')) {
        link = '/' + link;
    }
    // remove '#' and anything after it
    if (link.includes('#')) {
        link = link.slice(0, link.indexOf('#'));
    }

    // check if it is an extra page
    const extraPage = extraPages.find(p => p.url === link);
    if (extraPage) {
        return {
            ...extraPage,
            id: extraPage.id,
            score: 1,
            titles: extraPage.titles,
            content: extraPage.content,
            contentRaw: extraPage.content,
            url: extraPage.url,
            level: extraPage.level,
            description: extraPage.description
        };
    }

    const result = await queryCollection(event, 'docs').path(link).first();
    
    if (!result) return null;

    const legacy = result as { _path?: string; content?: string };
    const content = result.rawbody || legacy.content || result.description || '';
    return {
        id: legacy._path || result.id || link,
        title: result.title || 'Untitled',
        titles: [result.title || 'Untitled'],
        level: 1,
        content,
        contentRaw: content,
        score: 1,
        url: result.path || legacy._path || link,
        description: result.description || ''
    };
};

export async function openContextLinks(links: string[], event: H3Event): Promise<SearchResult[]> {
    const sections = await Promise.all([...new Set(links)].map(link => openLink(link, event)));
    return sections.filter((section): section is SearchResult => !!section?.content?.trim());
}
