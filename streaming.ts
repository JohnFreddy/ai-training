import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function main() {
    const stream = client.messages.stream({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 512,
        messages: [{ 
            role: "user", 
            content: "Tell me a short story about a developer who learned AI." 
        }],
    });

    for await (const chunk of stream) {
        if (chunk.type === "content_block_delta" && chunk.delta.type === "text_delta") {
            process.stdout.write(chunk.delta.text);
        }
    }

    const final = await stream.finalMessage();
    console.log(`\n\nTokens — input: ${final.usage.input_tokens}, output: ${final.usage.output_tokens}`);
}

main();