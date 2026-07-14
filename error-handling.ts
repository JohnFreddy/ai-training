import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function callWithRetry(userMessage: string, maxRetries = 3): Promise<string> {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            const response = await client.messages.create({
                model: "claude-haiku-4-5-20251001",
                max_tokens: 256,
                messages: [{ role: "user", content: userMessage }],
            });

            const block = response.content[0];
            return block.type === "text" ? block.text : "";

        } catch (err: any) {
            const isRetryable = err.status === 429 || err.status >= 500;

            if (isRetryable && attempt < maxRetries - 1) {
                const wait = Math.pow(2, attempt) * 1000; // 1s, 2s, 4s
                console.log(`Attempt ${attempt + 1} failed (${err.status}). Retrying in ${wait}ms...`);
                await new Promise(r => setTimeout(r, wait));
            } else {
                throw new Error(`API call failed after ${attempt + 1} attempts: ${err.message}`);
            }
        }
    }
    throw new Error("Unreachable");
}

async function main() {
    // Test with a valid call
    const result = await callWithRetry("What is 2 + 2?");
    console.log("Success:", result);

    // Test with a bad API key to see error handling
    const badClient = new Anthropic({ apiKey: "sk-ant-fake-key" });
    try {
        await badClient.messages.create({
            model: "claude-haiku-4-5-20251001",
            max_tokens: 64,
            messages: [{ role: "user", content: "Hello" }],
        });
    } catch (err: any) {
        console.log(`\nCaught expected error — status: ${err.status}, message: ${err.message}`);
    }
}

main();