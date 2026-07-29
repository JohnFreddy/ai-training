import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ─── Brave Search tool implementation ─────────────────────────────────────────

interface BraveResult {
  title: string;
  url: string;
  description: string;
}

async function braveSearch(query: string, count = 5): Promise<string> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`;

  const res = await fetch(url, {
    headers: {
      "Accept": "application/json",
      "Accept-Encoding": "gzip",
      "X-Subscription-Token": process.env.BRAVE_API_KEY!,
    },
  });

  if (!res.ok) {
    return `Search failed: ${res.status} ${res.statusText}`;
  }

  const data = await res.json() as { web?: { results?: BraveResult[] } };
  const results = data.web?.results ?? [];

  if (results.length === 0) return "No results found.";

  // Format results as clean text for Claude to read
  return results
    .map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.description}`)
    .join("\n\n");
}

// ─── Tool definition ───────────────────────────────────────────────────────────

const tools: Anthropic.Tool[] = [
  {
    name: "web_search",
    description:
      "Search the web for current information. Use this when you need up-to-date facts, recent news, prices, or anything that may have changed since your training data. Returns titles, URLs, and descriptions of the top results.",
    input_schema: {
      type: "object" as const,
      properties: {
        query: {
          type: "string",
          description: "The search query. Be specific for better results.",
        },
        count: {
          type: "number",
          description: "Number of results to return (1–10). Default 5.",
        },
      },
      required: ["query"],
    },
  },
];

// ─── Agent loop ────────────────────────────────────────────────────────────────

async function runSearchAgent(userMessage: string): Promise<void> {
  console.log(`\n${"─".repeat(60)}`);
  console.log(`User: ${userMessage}`);

  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: userMessage },
  ];

  const systemPrompt = `You are a research assistant with access to a web search tool.
When the user asks a question that requires current information, use the web_search tool.
After searching, synthesize the results into a clear, direct answer.
Always cite your sources by mentioning the URL or source name.`;

  while (true) {
    const response = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1024,
      system: systemPrompt,
      tools,
      messages,
    });

    if (response.stop_reason === "end_turn") {
      for (const block of response.content) {
        if (block.type === "text") {
          console.log(`\nClaude: ${block.text}`);
        }
      }
      break;
    }

    if (response.stop_reason === "tool_use") {
      messages.push({ role: "assistant", content: response.content });

      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const block of response.content) {
        if (block.type === "tool_use") {
          const input = block.input as { query: string; count?: number };
          console.log(`\n→ Searching: "${input.query}"`);

          const result = await braveSearch(input.query, input.count ?? 5);
          console.log(`← Got ${result.split("\n\n").length} results`);

          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: result,
          });
        }
      }

      messages.push({ role: "user", content: toolResults });
    }
  }
}

// ─── Test questions ────────────────────────────────────────────────────────────

async function main() {
  // Question that needs current data
  await runSearchAgent("What is the latest version of Node.js LTS?");

  // Question Claude can answer from training — it should NOT search
  await runSearchAgent("What does the acronym REST stand for?");

  // Question that benefits from search
  await runSearchAgent("What are the top 3 most downloaded npm packages right now?");
}

main();
