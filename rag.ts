import Anthropic from "@anthropic-ai/sdk";
import { VoyageAIClient } from "voyageai";
import { createClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
dotenv.config();

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const voyage = new VoyageAIClient({ apiKey: process.env.VOYAGE_API_KEY });
const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!
);

// ─── Step 1: Embed the user's question ───────────────────────────────────────

async function embedQuery(question: string): Promise<number[]> {
    const response = await voyage.embed({
        model: "voyage-3",
        input: [question],
        inputType: "query", // "query" (vs "document") tells Voyage this is a search query
    });
    return response.data![0].embedding!;
}

// ─── Step 2: Retrieve the most relevant chunks from Supabase ─────────────────

interface Document {
    id: number;
    content: string;
    metadata: { source: string; category: string };
    similarity: number;
}

async function retrieveDocuments(
    queryEmbedding: number[],
    matchCount = 3
): Promise<Document[]> {
    const { data, error } = await supabase.rpc("match_documents", {
        query_embedding: `[${queryEmbedding.map(n => n.toFixed(8)).join(",")}]`,
        match_count: matchCount,
    });

    if (error) throw new Error(`Retrieval failed: ${error.message}`);
    return data as Document[];
}

// ─── Step 3: Generate an answer using retrieved context ───────────────────────

async function generateAnswer(
    question: string,
    docs: Document[]
): Promise<void> {
    // Format retrieved docs as context for Claude
    const context = docs
        .map((doc, i) =>
            `[Source ${i + 1}: ${doc.metadata.source} | similarity: ${doc.similarity.toFixed(3)}]\n${doc.content}`
        )
        .join("\n\n");

    const systemPrompt = `You are a helpful customer support assistant.
Answer the user's question using ONLY the context provided below.
If the answer is not in the context, say "I don't have information about that."
Do not make up information. Cite which source(s) you used.

CONTEXT:
${context}`;

    console.log("\n── Retrieved context ──────────────────────────────────────");
    docs.forEach((doc, i) => {
        console.log(`[${i + 1}] (${doc.similarity.toFixed(3)}) ${doc.metadata.source}`);
        console.log(`    ${doc.content.slice(0, 80)}...`);
    });
    console.log("───────────────────────────────────────────────────────────\n");

    console.log("Answer: ");

    // Stream the answer
    const stream = anthropic.messages.stream({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 512,
        system: systemPrompt,
        messages: [{ role: "user", content: question }],
    });

    for await (const chunk of stream) {
        if (
            chunk.type === "content_block_delta" &&
            chunk.delta.type === "text_delta"
        ) {
            process.stdout.write(chunk.delta.text);
        }
    }

    const final = await stream.finalMessage();
    console.log(`\n\n[tokens — in: ${final.usage.input_tokens} | out: ${final.usage.output_tokens}]\n`);
}

// ─── Full RAG pipeline ────────────────────────────────────────────────────────

async function ask(question: string): Promise<void> {
    console.log(`\nQuestion: ${question}`);

    const queryEmbedding = await embedQuery(question);
    const docs = await retrieveDocuments(queryEmbedding, 3);
    await generateAnswer(question, docs);
}

// ─── Test with a few questions ────────────────────────────────────────────────

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
    await ask("How do I get a refund?");
    await delay(25000); // stay under 3 RPM rate limit
    await ask("What does the premium plan cost?");
    await delay(25000);
    await ask("How do I authenticate with the API?");
    await delay(25000);
    await ask("What is the capital of France?"); // should say it doesn't know
}

main();
