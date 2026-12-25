import {
  streamComplete as agentStreamComplete,
  buildMessages as agentBuildMessages,
  loadConfig as loadPackageConfig,
  saveConfig as savePackageConfig,
  isConfigReady,
  PROVIDERS as AGENT_PROVIDERS,
} from 'modeldispatcher-browser-agent';
import { createAIConfigStore, SEALED_KEY } from './aiConfigStore';
import { dispatcherFeatures } from '../modeldispatcher.config';

export const PROVIDERS = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    free: false,
    defaultModel: AGENT_PROVIDERS.gemini.defaultModel,
    placeholder: 'AIza...',
    infoUrl: 'https://aistudio.google.com/app/apikey',
    infoText: 'Get free key from Google AI Studio →',
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    free: true,
    defaultModel: AGENT_PROVIDERS.groq.defaultModel,
    placeholder: 'gsk_...',
    infoUrl: 'https://console.groq.com/keys',
    infoText: 'Get free key from Groq Console →',
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (Local)',
    free: true,
    noKey: true,
    defaultModel: AGENT_PROVIDERS.ollama.defaultModel,
    placeholder: 'http://localhost:11434',
    infoUrl: 'https://ollama.ai',
    infoText: 'Install Ollama on your machine →',
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    free: false,
    defaultModel: AGENT_PROVIDERS.anthropic.defaultModel,
    placeholder: 'sk-ant-...',
    infoUrl: 'https://console.anthropic.com/settings/keys',
    infoText: 'Get key from Anthropic Console →',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    free: false,
    defaultModel: AGENT_PROVIDERS.openai.defaultModel,
    placeholder: 'sk-...',
    infoUrl: 'https://platform.openai.com/api-keys',
    infoText: 'Get key from OpenAI Platform →',
  },
};

// `providers` is a fallback list ({ provider, model, apiKeys[] }[]) — see
// modeldispatcher-browser-agent's AgentConfig. Still populated by
// the single-provider initAI() below for the legacy settings UI and every
// existing test; the new <ModelPicker> UI (see APIKeySettings.jsx) writes
// this same shape directly via the package's own saveConfig()/loadConfig().
let config = { providers: [], ollamaUrl: 'http://localhost:11434' };

// Rate limiting: track last call time per action
const rateLimitMap = new Map();
const RATE_LIMIT_MS = 3000; // 3 second throttle between calls
/**
 * On for real users; off under unit tests and automated browsers, whose
 * scripted chats legitimately send faster than a person can.
 */
export function shouldRateLimitByDefault({ isTest, isAutomated }) {
  return !isTest && !isAutomated;
}

let rateLimitingEnabled = shouldRateLimitByDefault({
  isTest: typeof process !== 'undefined' && Boolean(process.env.NODE_ENV === 'test' || process.env.VITEST),
  isAutomated: typeof navigator !== 'undefined' && navigator.webdriver === true,
});

function checkRateLimit(key) {
  // Skip rate limiting in test environment
  if (!rateLimitingEnabled) return;

  const now = Date.now();
  const lastCall = rateLimitMap.get(key) || 0;
  if (now - lastCall < RATE_LIMIT_MS) {
    const waitMs = RATE_LIMIT_MS - (now - lastCall);
    throw new Error(`Rate limited. Please wait ${Math.ceil(waitMs / 1000)}s before next request.`);
  }
  rateLimitMap.set(key, now);
}

// Export for testing purposes
export function _setRateLimitingEnabled(enabled) {
  rateLimitingEnabled = enabled;
}

export function _resetRateLimitForTests() {
  rateLimitMap.clear();
  rateLimitingEnabled = false;
}

/** Single-provider entry point — still the legacy settings UI's shape.
 * Always produces exactly one provider entry (with or without a key, same
 * as the old `{ provider, apiKey }` did), so `getCurrentProvider()`/
 * `isAIReady()` behave exactly as before for every existing caller. */
export function initAI(provider, apiKey, model, ollamaUrl) {
  const p = provider || 'gemini';
  const key = String(apiKey ?? '').trim();
  const resolvedModel = (model && String(model).trim()) || PROVIDERS[p]?.defaultModel || '';
  config = {
    providers: [{ provider: p, model: resolvedModel, apiKeys: p === 'ollama' || !key ? [] : [key] }],
    ollamaUrl: ollamaUrl || 'http://localhost:11434',
  };
}

export const AI_CONFIG_UPDATED = 'ai-config-updated';

const configStore = createAIConfigStore();

/** The AI settings as saved, for the settings screen. Call `unlockAIConfig()` first. */
export const loadSavedAIConfig = () => loadPackageConfig(configStore.storage);

/** Save the AI settings, encrypted where the browser can, and start using them. */
export function saveAIConfig(next) {
  savePackageConfig(next, configStore.storage);
  loadAIConfigFromStorage();
}

const LEGACY_FIELDS = ['aiProvider', 'aiApiKey', 'anthropicApiKey', 'aiModel', 'ollamaUrl'];

/** Move a key saved before the shared settings screen into the encrypted settings. */
async function adoptLegacyFields() {
  if (loadSavedAIConfig().providers.length === 0) {
    loadAIConfigFromStorage();
    if (!isAIReady()) return;
    savePackageConfig(config, configStore.storage);
  }
  if (!await configStore.settled()) return;
  LEGACY_FIELDS.forEach((field) => localStorage.removeItem(field));
}

async function readSavedConfig() {
  await configStore.unlock();
  // The old settings screen (feature flag off) still reads and writes the separate fields.
  if (dispatcherFeatures.ui) await adoptLegacyFields();
  loadAIConfigFromStorage();
}

let unlocking = null;

/**
 * Decrypt the saved AI settings. The chat and the settings screen wait for this
 * before they open, so neither can mistake "still locked" for "no key yet".
 */
export function unlockAIConfig() {
  unlocking ??= readSavedConfig().then(() => {
    window.addEventListener('storage', (event) => {
      if (event.key === SEALED_KEY) configStore.unlock().then(loadAIConfigFromStorage);
    });
  });
  return unlocking;
}

/** Reload the active config (call when opening chat, and after any AI
 * settings change). Prefers the new multi-provider blob the shared
 * <ModelPicker> writes; falls back to the legacy per-field keys for
 * existing users who saved a key before this app adopted it, or when the
 * legacy settings UI is still in use (see modeldispatcher.config.js). */
export function loadAIConfigFromStorage() {
  const packageConfig = loadSavedAIConfig();
  if (packageConfig.providers.length > 0) {
    config = packageConfig;
  } else {
    const provider = localStorage.getItem('aiProvider') || 'gemini';
    const apiKey = (localStorage.getItem('aiApiKey')
      || localStorage.getItem('anthropicApiKey') || '').trim();
    const model = (localStorage.getItem('aiModel') || '').trim();
    const ollamaUrl = (localStorage.getItem('ollamaUrl') || 'http://localhost:11434').trim();
    initAI(provider, apiKey, model, ollamaUrl);
  }
  const ready = isAIReady();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AI_CONFIG_UPDATED, { detail: { ready } }));
  }
  return ready;
}

export function isAIReady() {
  return isConfigReady(config);
}

/** The first configured provider, for display only (e.g. "Gemini is
 * answering") — with more than one configured, which one actually answers
 * a given request depends on runtime fallback, not this. */
export function getCurrentProvider() {
  return config.providers[0]?.provider;
}

// Request/response translation, SSE parsing, and Ollama URL validation for
// every provider now live in modeldispatcher-browser-agent (the
// shared core extracted from this file — and JobFlowTracker/HighFive/
// StepByLearn, which had each independently built the same thing). This
// file keeps only what's genuinely app-specific: the PROVIDERS table's own
// copy/wording, config state, rate limiting, and the prompt below.

/**
 * Build a provider-safe chat history from UI messages.
 * Ensures user-first ordering (required by Anthropic/Gemini) and strict alternation.
 * Validates and sanitizes message roles to prevent injection.
 */
const SIM_TRIGGER = '__sim_start__';

export function buildApiMessages(uiMessages, { appendSimBegin = false } = {}) {
  return agentBuildMessages(uiMessages, {
    forceTrailingFiller: appendSimBegin,
    dropContent: SIM_TRIGGER,
  });
}

/** Point the active and the saved config at the model that took over a retired one. */
function adoptModel({ provider, from, to }) {
  config = {
    ...config,
    providers: config.providers.map((entry) => (
      entry.provider === provider && entry.model === from ? { ...entry, model: to } : entry
    )),
  };
  if (loadSavedAIConfig().providers.length > 0) savePackageConfig(config, configStore.storage);
  else localStorage.setItem('aiModel', to);
}

// Room for a list of proposed tasks; models that think first spend part of it on that.
const MAX_REPLY_TOKENS = 4096;

// Multi-turn chat streaming (messages must already be normalized via buildApiMessages)
export async function streamChat(messages, systemPrompt, onChunk, { signal, onModelReplaced } = {}) {
  // Rate limit check
  checkRateLimit('chat-stream');

  const apiMessages = Array.isArray(messages) && messages.length > 0
    ? messages
    : buildApiMessages(messages);
  const emit = (text) => {
    try {
      onChunk(String(text ?? ''));
    } catch { /* ignore UI callback errors */ }
  };

  if (!isConfigReady(config)) {
    throw new Error('AI is not configured — add a provider and key (or Ollama) in AI settings.');
  }

  return agentStreamComplete(config, apiMessages, {
    systemInstruction: systemPrompt,
    onChunk: emit,
    signal,
    maxTokens: MAX_REPLY_TOKENS,
    onModelReplaced: (replacement) => {
      adoptModel(replacement);
      onModelReplaced?.(replacement);
    },
  });
}
