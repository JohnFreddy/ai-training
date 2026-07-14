import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

type Message = { role: "user" | "assistant"; content: string };
const messages: Message[] = [];

async function chat(userMessage: string): Promise<string> {
    messages.push({ role: "user", content: userMessage });

    const response = await client.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 512,
        messages,
    });

    const block = response.content[0];
    const reply = block.type === "text" ? block.text : "";

    messages.push({ role: "assistant", content: reply });
    return reply;
}

async function main() {
    console.log(await chat("My name is Fredy and I am learning AI development."));
    console.log(await chat("What is my name and what am I learning?"));
    console.log(await chat("Give me one tip for someone in my situation."));
}

main();