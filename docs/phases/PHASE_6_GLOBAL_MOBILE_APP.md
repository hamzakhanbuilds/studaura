# Phase 6: Global Zero-Hardware Mobile App (Expo + PWA)

## Goal
Make StudAura usable by **any student worldwide on any phone**—including 2–4 GB RAM budget Android devices with zero laptop, GPU, or Docker setup—using **Device-Aware Graceful Degradation** across three capability tiers.

## Core Principle
**Search, OCR, citation verification, and flashcard export require almost zero hardware.** Only LLM synthesis is compute-heavy, so the mobile client decouples retrieval/verification (always on-phone) from optional generation.

## 3-Tier Device-Aware Architecture

| Tier | Target Device | What Runs | Network Needed |
| :--- | :--- | :--- | :--- |
| **Tier 1: Instant Study Engine** | Any phone (2 GB+ RAM) | Native Camera OCR + SQLite `FTS5` search + PDF highlight viewer + Anki `.apkg` export | **100% Offline** |
| **Tier 2: Verified Free-Cloud Synthesis** | Budget phones with mobile data | Sends *only* top-3 retrieved chunks to free-tier APIs (Gemini/Groq/OpenRouter free tier or campus relay) + **on-phone Deterministic Citation Gate** | Minimal data (~5 KB/query) |
| **Tier 3: Full Offline Micro-LLM** | Mid/high-end phones (6 GB+ RAM) | Quantized `0.5B–1.5B` GGUF model via `llama.rn` (`Qwen2.5-0.5B` / `Llama-3.2-1B`) | **100% Offline** |

## Tasks

1. **Mobile Client Scaffold (`mobile/` — Expo + React Native + Web/PWA):**
   - Initialize an Expo (TypeScript strict) app configured with `expo-router` and `metro` web/PWA support (`manifest.json` + service worker for offline shell caching).
   - Add a **Device Capability Detector** (`mobile/src/core/deviceTier.ts`) using `expo-device` (`totalMemory`) to auto-select Tier 1+2 on `< 6 GB` RAM phones and unlock Tier 3 on `>= 6 GB` RAM devices without crashing low-end hardware.
2. **On-Device Native OCR & Document Storage (`mobile/src/ingestion/`):**
   - Use **Google ML Kit Text Recognition** (Android) and **Apple Vision** (iOS) for `< 300ms` offline camera OCR on handwritten notes and textbook pages.
   - Store extracted `DocumentChunk` records (`source_id`, `file_name`, `page_number`, `paragraph_index`, `text`) in `expo-sqlite` with `FTS5` virtual tables for instant offline BM25 search.
3. **On-Phone Deterministic Citation Gate (`mobile/src/verification/verifier.ts`):**
   - Port the citation-verification logic from Phase 2 into pure TypeScript so it runs **locally on the phone** regardless of whether Tier 2 (free cloud API) or Tier 3 (`llama.rn`) generated the answer.
   - Enforce strict `[cN]` span verification and explicit refusal when retrieved `FTS5` / chunk scores fall below the grounding threshold.
4. **Low-Bandwidth Tier 2 Provider Adapter (`mobile/src/generation/providers/`):**
   - Define a clean `SynthesisProvider` interface with adapters for:
     - Free-tier cloud APIs (user-supplied free key for Gemini / Groq / OpenRouter, sending *only* the top-3 retrieved chunks, never full PDFs).
     - Optional self-hosted campus/NGO StudAura relay URL.
     - Optional Tier 3 `llama.rn` local GGUF inference.
5. **Mobile AnkiDroid / AnkiMobile Export (`mobile/src/export/anki.ts`):**
   - Generate `.apkg` decks on-device or share via native OS Share Sheet / Android Intent directly into **AnkiDroid** in one tap.

## Acceptance Criteria

- App installs and runs smoothly on a low-RAM Android emulator/device (`2 GB` RAM) without attempting to load heavy model weights.
- Pointing the camera at a textbook page extracts text offline and indexes it into `expo-sqlite` `FTS5` with page provenance.
- Tier 2 synthesis sends only retrieved context chunks and runs the deterministic citation gate **on-device** before rendering `[cN]` pills.
- Exporting a study set opens cleanly in AnkiDroid / OS Share Sheet.

## Added after Phase 6: scanning and in-app review

- Camera text recognition uses `expo-text-extractor` 0.2.2 (the release built for Expo 52) on both platforms. It needs a development or release build, not Expo Go, and reads Latin script only on Android.
- Saved flashcards are reviewed in the app (`app/review.tsx`), scheduled by `src/review/schedule.ts`, a small rewrite of the FSRS-6 memory model from [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (MIT, Copyright (c) Open Spaced Repetition). Anki export is still available from the review screen.
