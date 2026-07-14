import Anthropic from "@anthropic-ai/sdk";
import * as readline from "readline";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";
import { fileURLToPath } from "url";

dotenv.config();

// ─── Config ───────────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface Config {
    systemPrompt: string;
    model: string;
    maxTokens: number;
}

function loadConfig(): Config {
    const configPath = path.join(__dirname, "config.json");
    try {
        const raw = fs.readFileSync(configPath, "utf-8");
        return JSON.parse(raw);
    } catch {
        // Fallback defaults if config.json is missing
        return {
            systemPrompt: "You are a helpful assistant.",
            model: "claude-haiku-4-5-20251001",
            maxTokens: 1024,
        };
    }
}

// ─── History ──────────────────────────────────────────────────────────────────

const HISTORY_FILE = path.join(__dirname, "history.json");

interface Turn {
    role: "user" | "assistant";
    content: string;
}

function saveHistory(messages: Turn[]): void {
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(messages, null, 2), "utf-8");
}

// ─── API call with retry ───────────────────────────────────────────────────────

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function streamWithRetry(
    messages: Turn[],
    config: Config,
    maxRetries = 3
): Promise<{ reply: string; inputTokens: number; outputTokens: number }> {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            const stream = client.messages.stream({
                model: config.model,
                max_tokens: config.maxTokens,
                system: config.systemPrompt,
                messages,
            });

            let reply = "";

            // Print each token as it arrives (streaming UX)
            for await (const chunk of stream) {
                if (
                    chunk.type === "content_block_delta" &&
                    chunk.delta.type === "text_delta"
                ) {
                    process.stdout.write(chunk.delta.text);
                    reply += chunk.delta.text;
                }
            }

            const final = await stream.finalMessage();
            return {
                reply,
                inputTokens: final.usage.input_tokens,
                outputTokens: final.usage.output_tokens,
            };
        } catch (err: any) {
            const isRetryable = err.status === 429 || err.status >= 500;
            if (isRetryable && attempt < maxRetries - 1) {
                const wait = Math.pow(2, attempt) * 1000;
                console.error(
                    `\n⚠️  API error (${err.status}). Retrying in ${wait / 1000}s...`
                );
                await new Promise((r) => setTimeout(r, wait));
            } else {
                throw new Error(
                    `API call failed after ${attempt + 1} attempt(s): ${err.message}`
                );
            }
        }
    }
    throw new Error("Unreachable");
}

// ─── Main chatbot loop ─────────────────────────────────────────────────────────

async function main() {
    const config = loadConfig();
    const messages: Turn[] = [];

    // Set up readline for interactive terminal input
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });

    // Helper: ask a question and return the answer as a Promise
    const ask = (prompt: string): Promise<string> =>
        new Promise((resolve) => rl.question(prompt, resolve));

    console.log("─────────────────────────────────────────");
    console.log("  Claude CLI Chatbot");
    console.log(`  Model : ${config.model}`);
    console.log(`  System: "${config.systemPrompt.slice(0, 60)}..."`);
    console.log("  Commands: /clear  /exit");
    console.log("─────────────────────────────────────────\n");

    // Main loop — keeps running until user types /exit
    while (true) {
        let input: string;
        try {
            input = (await ask("You: ")).trim();
        } catch {
            // Ctrl+D (EOF) — exit gracefully
            console.log("\nGoodbye!");
            break;
        }

        if (!input) continue; // ignore empty lines

        // ── Commands ──
        if (input === "/exit") {
            console.log("Goodbye!");
            break;
        }

        if (input === "/clear") {
            messages.length = 0; // empty the array in place
            saveHistory(messages);
            console.log("✓ Conversation cleared.\n");
            continue;
        }

        // ── Normal message ──
        messages.push({ role: "user", content: input });

        process.stdout.write("\nClaude: ");

        try {
            const { reply, inputTokens, outputTokens } = await streamWithRetry(
                messages,
                config
            );

            // Add assistant reply to history so the next turn has full context
            messages.push({ role: "assistant", content: reply });

            // Save history to disk after every turn
            saveHistory(messages);

            // Token display — helps you build cost intuition
            console.log(
                `\n\n[tokens — in: ${inputTokens} | out: ${outputTokens} | total: ${inputTokens + outputTokens}]\n`
            );
        } catch (err: any) {
            console.error(`\n❌ Error: ${err.message}\n`);
        }
    }

    rl.close();
}

main();