import assert from "node:assert/strict";
import { test } from "node:test";
import { friendlyReason, friendlyUploadStatus } from "./plain.ts";

const JARGON = /rrf|chunk|bm25|fts5|qdrant|embedding|score/i;

test("friendlyReason explains every backend reason without jargon", () => {
  const reasons = [
    null,
    "No matching chunks found.",
    "Top RRF score 0.0120 below 0.2000.",
    "The local model 'qwen2.5:7b' could not generate an answer. Check that Ollama is running.",
    "No chunks retrieved.",
    "Top RRF score 0.0100 is below grounding floor 0.2000.",
    "Model reported insufficient evidence.",
    "Uncited sentence detected: 'Plants are green'",
    "Unknown citation marker [c9].",
    "Sentence lexical overlap 0.05 below threshold 0.20.",
    "Empty response.",
    "something unexpected",
  ];
  for (const reason of reasons) {
    const { message, tip } = friendlyReason(reason);
    assert.ok(message.length > 0);
    assert.ok(friendlyReason(reason).badge.length > 0);
    assert.doesNotMatch(message, JARGON);
    if (tip) assert.doesNotMatch(tip, JARGON);
  }
  assert.match(friendlyReason("No matching chunks found.").message, /none of your notes/i);
  assert.match(friendlyReason("Ollama is down").message, /local ai/i);
  assert.equal(friendlyReason("Ollama is down").badge, "Local AI not set up yet");
  assert.match(friendlyReason("Uncited sentence detected: 'x'").message, /held it back/);
  assert.match(friendlyReason("Sentence lexical overlap 0.05 below threshold 0.20.").message, /held it back/);
});

test("friendlyUploadStatus counts sections and translates warnings", () => {
  assert.equal(friendlyUploadStatus("bio.pdf", 1), "Added bio.pdf (1 section).");
  assert.match(friendlyUploadStatus("scan.png", 0), /couldn't find any text/);
  const withWarnings = friendlyUploadStatus("notes.png", 4, [
    "2 OCR chunk(s) fell below confidence threshold 0.75 and may need human review.",
    "Dense vector indexing skipped because Ollama embeddings are unavailable.",
  ]);
  assert.match(withWarnings, /4 sections/);
  assert.match(withWarnings, /handwriting/);
  assert.doesNotMatch(withWarnings, JARGON);
});
