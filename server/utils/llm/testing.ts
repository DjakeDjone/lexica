import type { H3Event } from "h3";
import { openContextLinks } from "../search";
import { createGroqClient, getResponseContent, sectionsToContext } from "./shared";
import { systemPromptForGrading, systemPromptForTestGeneration } from "./prompts";
import type { TestAnswer, TestGrading, TestQuestion } from "./types";

async function loadTestSources(links: string[], event: H3Event) {
    const sections = await openContextLinks(links, event);
    if (!sections.length) {
        throw createError({ statusCode: 422, statusMessage: "The selected test sources are unavailable. Choose another source." });
    }
    return sections;
}

export const generateTest = async (contextLinks: string[], event: H3Event, topic?: string) => {
    const relevantSections = await loadTestSources(contextLinks, event);
    const context = sectionsToContext(relevantSections);
    const groq = createGroqClient();
    const response = await groq.chat.completions.create({
        model: DEFAULT_LLM_MODEL,
        messages: [
            { role: "system", content: systemPromptForTestGeneration },
            { role: "user", content: `Context:\n${context}\n\n${topic?.trim() || "Generate a test."}` },
        ],
        response_format: { type: "json_object" },
        temperature: 0.1,
    });

    const parsedContent = JSON.parse(getResponseContent(response));
    if (!Array.isArray(parsedContent?.questions) || !parsedContent.questions.length) {
        throw createError({ statusCode: 502, statusMessage: "The AI returned no test questions. Please try again." });
    }
    return {
        test: parsedContent.questions as TestQuestion[],
        relevantSections: relevantSections.map((section) => ({
            title: section.title,
            url: section.url,
        })),
    };
};

export const gradeTest = async (
    questions: TestQuestion[],
    answers: TestAnswer[],
    contextLinks: string[],
    event: H3Event,
): Promise<TestGrading[]> => {
    const context = sectionsToContext(await loadTestSources(contextLinks, event));
    const groq = createGroqClient();
    const response = await groq.chat.completions.create({
        model: DEFAULT_LLM_MODEL,
        messages: [
            { role: "system", content: systemPromptForGrading },
            {
                role: "user",
                content: `Context:\n${context}\n\nQuestions:\n${JSON.stringify(
                    questions,
                )}\n\nUser Answers:\n${JSON.stringify(answers)}\n\nGrade the test.`,
            },
        ],
        response_format: { type: "json_object" },
        temperature: 0.1,
    });

    const parsedContent = JSON.parse(getResponseContent(response));
    const grading: TestGrading[] = parsedContent?.grading;
    if (!Array.isArray(grading) || !questions.every(q =>
        grading.some(item => item?.questionId === q.id && typeof item.correct === "boolean"))) {
        throw createError({ statusCode: 502, statusMessage: "The AI returned incomplete grades. Please submit the test again." });
    }
    return grading;
};
