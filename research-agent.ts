import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ─── Tool implementations ──────────────────────────────────────────────────────

async function braveSearch(query: string, count = 5): Promise<string> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`;
  const res = await fetch(url, {
    headers: {
      "Accept": "application/json",
      "Accept-Encoding": "gzip",
      "X-Subscription-Token": process.env.BRAVE_API_KEY!,
    },
  });
  if (!res.ok) return `Search failed: ${res.status}`;
  const data = await res.json() as { web?: { results?: Array<{ title: string; url: string; description: string }> } };
  const results = data.web?.results ?? [];
  if (results.length === 0) return "No results found.";
  return results
    .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.description}`)
    .join("\n\n");
}

async function fetchPage(url: string, maxChars = 8000): Promise<string> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ResearchBot/1.0)" },
      signal: AbortSignal.timeout(8000), // 8 second timeout
    });
    if (!res.ok) return `Failed to fetch page: ${res.status}`;

    const html = await res.text();

    // Strip HTML tags and clean up whitespace — basic but effective
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, "")   // remove scripts
      .replace(/<style[\s\S]*?<\/style>/gi, "")      // remove styles
      .replace(/<[^>]+>/g, " ")                       // remove all tags
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/\s{2,}/g, " ")                        // collapse whitespace
      .trim();

    // Return first maxChars characters — fits comfortably in context
    return text.length > maxChars
      ? text.slice(0, maxChars) + `\n\n[Page truncated at ${maxChars} chars]`
      : text;
  } catch (err: any) {
    return `Could not fetch page: ${err.message}`;
  }
}

// ─── Tool definitions ──────────────────────────────────────────────────────────

const tools: Anthropic.Tool[] = [
  {
    name: "web_search",
    description:
      "Search the web for current information. Returns titles, URLs, and short descriptions. Use this first to find relevant sources.",
    input_schema: {
      type: "object" as const,
      properties: {
        query: { type: "string", description: "Search query" },
        count: { type: "number", description: "Number of results (1–10)" },
      },
      required: ["query"],
    },
  },
  {
    name: "fetch_page",
    description:
      "Fetch and read the full text content of a web page. Use this after web_search to read the most relevant pages in detail before writing your final answer.",
    input_schema: {
      type: "object" as const,
      properties: {
        url: { type: "string", description: "The full URL to fetch" },
      },
      required: ["url"],
    },
  },
];

// ─── Tool dispatcher ───────────────────────────────────────────────────────────

async function runTool(name: string, input: Record<string, any>): Promise<string> {
  if (name === "web_search") return braveSearch(input.query, input.count);
  if (name === "fetch_page") return fetchPage(input.url);
  return `Unknown tool: ${name}`;
}

// ─── Agent loop ────────────────────────────────────────────────────────────────

async function runResearchAgent(question: string): Promise<void> {
  console.log(`\n${"═".repeat(65)}`);
  console.log(`RESEARCH QUESTION: ${question}`);
  console.log("═".repeat(65));

  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: question },
  ];

  const system = `You are a research assistant. When asked a question:
1. Use web_search to find relevant sources
2. Use fetch_page on the 1–2 most relevant URLs to read them in detail
3. Write a clear, well-structured answer that synthesizes what you found
4. Always cite your sources at the end with the URL

Be thorough but concise. Prefer authoritative sources.`;

  let stepCount = 0;

  while (true) {
    const response = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 2048,
      system,
      tools,
      messages,
    });

    if (response.stop_reason === "end_turn") {
      for (const block of response.content) {
        if (block.type === "text") {
          console.log(`\n${block.text}`);
        }
      }
      console.log(`\n[Completed in ${stepCount} tool call(s)]`);
      break;
    }

    if (response.stop_reason === "tool_use") {
      messages.push({ role: "assistant", content: response.content });

      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const block of response.content) {
        if (block.type === "tool_use") {
          stepCount++;
          const input = block.input as Record<string, any>;
          const label = block.name === "web_search"
            ? `Searching: "${input.query}"`
            : `Reading: ${input.url}`;
          console.log(`\nStep ${stepCount} → ${label}`);

          const result = await runTool(block.name, input);
          console.log(`  ✓ Done (${result.length} chars returned)`);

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

// ─── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  await runResearchAgent(
    "What is the Claude Agent SDK and what can you build with it?"
  );
}

main();
