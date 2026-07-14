import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
});

async function main() {
    const response = await client.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 256,
        messages: [
            { role: "user", content: "Hello! Explain what you are in one sentence." },
        ],
    });

    const block = response.content[0];
    if (block.type === "text") {
    console.log(block.text);
    console.log(`\nTokens used — input: ${response.usage.input_tokens}, output: ${response.usage.output_tokens}`);
    }
}

main();