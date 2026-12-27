// Reads an answer as it comes: server-sent events (Anthropic, OpenAI and its likes) and JSON by lines (Ollama). Decision IDs: ADR-0116.

async function* linesOf(response: Response): AsyncGenerator<string> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (rest + value).split(/\r?\n/);
      rest = lines.pop()!;
      yield* lines;
    }
    if (rest) yield rest;
  } finally {
    // Whoever stops reading stops the model.
    void reader.cancel().catch(() => undefined);
  }
}

/** Each event as an object. A line that is no JSON ends the answer: it broke off there. */
export async function* eventsOf<T>(response: Response, kind: 'sse' | 'lines'): AsyncGenerator<T> {
  for await (const line of linesOf(response)) {
    // Other lines of SSE name the event, separate events or are comments.
    const data = kind === 'lines' ? line : /^data: ?(.*)$/.exec(line)?.[1];
    if (!data?.trim()) continue;
    if (data === '[DONE]') return;
    let event: T;
    try {
      event = JSON.parse(data) as T;
    } catch {
      return;
    }
    yield event;
  }
}
