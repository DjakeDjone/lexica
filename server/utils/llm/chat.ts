import type { ChatCompletionMessageParam } from "groq-sdk/resources/chat/completions";
import type { H3Event } from "h3";
import type { SearchResult } from "../search";
import { openLink } from "../search";
import { getRelevantSections } from "../llm-search";
import { systemPromptWithContext, systemPromptWithoutContext } from "./prompts";
import { LEXA_CHAT_MODEL } from "./config";
import { createGroqClient, sectionsToContext, truncateText } from "./shared";

export const askLLM = async (
    prompt: string,
    history: ChatCompletionMessageParam[] = [],
    event: H3Event,
    contextLinks?: string[],
    withoutContext?: boolean,
    aiSettings: { model?: string; useTools?: boolean } = {},
) => {
    let relevantSections: SearchResult[] = [];

    // Bound old turns and document excerpts to leave room in the provider's input budget.
    const recentHistory = history.slice(-6).map(message => typeof message.content === "string"
        ? { ...message, content: truncateText(message.content, 1000) }
        : message);
    if (!withoutContext) {
        if (!contextLinks) {
            relevantSections = await getRelevantSections(prompt, event, recentHistory);
        } else {
            for (const link of contextLinks) {
                const section = await openLink(link, event);
                if (section) {
                    relevantSections.push(section);
                } else {
                    console.warn(`Could not fetch section for link: ${link}, ${section}`);
                }
            }
        }
    }

    const excerptLength = Math.floor(12000 / Math.max(1, relevantSections.length));
    const context = sectionsToContext(relevantSections.map(section => ({
        ...section,
        content: truncateText(section.content ?? "", excerptLength),
    })));
    const promptWithContext = `
        Context:
        ${context}

        Question:
        ${prompt}
      `;

    const messages: ChatCompletionMessageParam[] = [
        {
            role: "system",
            content: withoutContext ? systemPromptWithoutContext : systemPromptWithContext,
        },
        ...recentHistory,
        {
            role: "user",
            content: withoutContext ? prompt : promptWithContext,
        },
    ];

    const model = aiSettings.model || LEXA_CHAT_MODEL;
    const groq = createGroqClient();
    const response = await groq.chat.completions.create({
        model,
        reasoning_effort: model === LEXA_CHAT_MODEL ? "none" : undefined,
        messages,
        max_completion_tokens: 4096,
        temperature: 0.1,
        top_p: 1,
        stream: true,
    });

    return {
        response,
        relevantSections: relevantSections.map((section) => {
            const { content, ...rest } = section;
            return rest;
        }),
    };
};
