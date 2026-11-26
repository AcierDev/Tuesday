// Models for label scanning, Ask Tuesday summaries and the delivery briefing.
// Labels use the full gpt-5.4: on image-only labels gpt-5.4-nano invented numbers
// and gpt-5.4-mini misread about a third more than gpt-5.4 did.
export const OPENAI_LABEL_MODEL = "gpt-5.4";
export const OPENAI_TEXT_MODEL = "gpt-5.4-mini";
// Reading a number or writing a short summary needs no hidden reasoning tokens.
export const OPENAI_REASONING_EFFORT = "none";
export const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
