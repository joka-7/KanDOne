import { useState, useRef, useEffect, useCallback, Component } from 'react';
import { X, Send, Square, Mic, Volume2, VolumeX, Save, MessageSquare, ExternalLink, SquarePen } from 'lucide-react';
import { EXTERNAL_CHAT_PROVIDERS, loadExternalChatFavorite } from 'modeldispatcher-browser-agent';
import { NoProviderPrompt, ConversationIntro } from 'modeldispatcher-react-ui';
import 'modeldispatcher-react-ui/styles.css';
import {
  streamChat, buildApiMessages, loadAIConfigFromStorage, isAIReady, getCurrentProvider,
  PROVIDERS, AI_CONFIG_UPDATED,
} from '../services/aiAssistant';
import { delimUserField } from '../utils/promptSafety';
import { scoreTask } from '../utils/taskPriority';
import { parseAssistantReply, ASSISTANT_ACTION_PROTOCOL } from '../utils/assistantActions';
import { getReplyLanguagePrompt, getTaskContextPrompt } from '../services/coachPrompts';
import AssistantSuggestions from './AssistantSuggestions';
import { useModalA11y } from '../hooks/useModalA11y';
import { useSpeechInput } from '../hooks/useSpeechInput';
import { useSpeechOutput } from '../hooks/useSpeechOutput';

const SIM_TRIGGER = '__sim_start__';

function safeTranslate(t, key, fallback) {
  if (typeof t === 'function') return t(key, fallback);
  return fallback ?? key;
}

/** KanDOne only supports these three locales — anything else (or i18next
 * not yet initialized) falls back to English, matching every other
 * `modeldispatcher-react-ui` consumer's convention. */
function toPickerLocale(language) {
  return language === 'he' || language === 'fr' ? language : 'en';
}

/** Best-effort clipboard copy — never throws (permissions/non-secure context). */
function copyToClipboard(text) {
  navigator.clipboard?.writeText(text).catch(() => {});
}

/** "Or ask directly: ChatGPT / Claude / Gemini / Groq" — a no-key escape
 * hatch for a failed chat turn, offering the exact question back to the
 * user as a deep link into a free public AI chat product. */
function ExternalChatLinks({ question, t }) {
  if (!question) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-gray-500 mt-1">
      <ExternalLink size={11} className="shrink-0" />
      <span>{safeTranslate(t, 'chat.askElsewhere', 'Or ask directly:')}</span>
      {Object.values(EXTERNAL_CHAT_PROVIDERS).map((provider) => {
        const url = provider.buildUrl ? provider.buildUrl(question) : provider.homeUrl;
        return (
          <a
            key={provider.id}
            href={url}
            target="_blank"
            rel="noreferrer"
            onClick={() => copyToClipboard(question)}
            className="font-medium text-purple-600 hover:text-purple-700 underline"
          >
            {provider.name}
          </a>
        );
      })}
    </div>
  );
}

function MarkdownText({ text }) {
  const safe = String(text ?? '');
  if (!safe) return null;
  return (
    <span>
      {safe.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith('**') && part.endsWith('**')
          ? <strong key={i}>{part.slice(2, -2)}</strong>
          : <span key={i}>{part}</span>
      )}
    </span>
  );
}

/** Openers for an empty chat: one press instead of a blank box. */
function QuickPrompts({ hasTask, onPick, t }) {
  const prompts = hasTask
    ? [
      safeTranslate(t, 'chat.prompts.breakDown', 'Break this task into steps'),
      safeTranslate(t, 'chat.prompts.firstStep', 'What is the smallest first step?'),
    ]
    : [
      safeTranslate(t, 'chat.prompts.planDay', 'Plan my day'),
      safeTranslate(t, 'chat.prompts.whatNext', 'What should I do first?'),
      safeTranslate(t, 'chat.prompts.brainDump', 'I will write everything on my mind, turn it into tasks'),
    ];
  return (
    <div className="flex flex-wrap justify-center gap-2 mt-4">
      {prompts.map((prompt) => (
        <button
          key={prompt}
          type="button"
          onClick={() => onPick(prompt)}
          className="px-3 py-2 rounded-full border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
        >
          {prompt}
        </button>
      ))}
    </div>
  );
}

const VOICE_PROBLEMS = {
  denied: 'The microphone is blocked. Allow it for this site in your browser settings.',
  noMic: 'No microphone was found.',
  noSpeech: 'I did not hear anything. Try again.',
  language: 'This browser cannot recognise speech in this language.',
  network: 'Speech recognition needs an internet connection.',
  failed: 'Speech recognition did not work. Try again or type.',
  noVoice: 'This device has no voice for this language.',
};

/** What the microphone or the reading voice is doing, in one line above the box. */
function VoiceStatus({ listening, problem, t }) {
  const text = listening
    ? safeTranslate(t, 'chat.voice.listening', 'Listening… Your browser may send the sound to its speech service.')
    : problem && safeTranslate(t, `chat.voice.${problem}`, VOICE_PROBLEMS[problem]);
  return (
    <p role="status" className={`text-xs ${text ? 'mb-2' : ''} ${listening ? 'text-gray-500' : 'text-red-600'}`}>{text}</p>
  );
}

function Message({ msg, onSave, onApply, tasks, lang, t }) {
  const isUser = msg.role === 'user';
  const [saved, setSaved] = useState(false);
  const { text: content, actions } = isUser
    ? { text: String(msg.content ?? ''), actions: [] }
    : parseAssistantReply(msg.content, tasks);

  const handleSave = () => {
    if (!content || !onSave) return;
    onSave(content);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3 group`}>
      <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed relative ${
        isUser
          ? 'bg-emerald-700 text-white rounded-ee-sm'
          : 'bg-gray-100 text-gray-800 rounded-es-sm'
      }`}>
        {content.split('\n').map((line, i) => (
          <p key={i} className={i > 0 ? 'mt-1' : ''}><MarkdownText text={line} /></p>
        ))}
        {msg.streaming && (
          <span className="inline-block w-1.5 h-3.5 bg-indigo-400 animate-pulse rounded ml-0.5 align-middle" />
        )}
        {onApply && !msg.streaming && actions.length > 0 && (
          <AssistantSuggestions actions={actions} applied={Boolean(msg.applied)} onApply={onApply} lang={lang} t={t} />
        )}
        {!isUser && !msg.streaming && onSave && content && (
          <button
            onClick={handleSave}
            className={`mt-2 text-[11px] flex items-center gap-1 transition-colors ${
              saved ? 'text-green-600 font-medium' : 'text-gray-400 hover:text-indigo-600'
            }`}
          >
            <Save size={11} />
            {saved
              ? safeTranslate(t, 'chat.saved', 'Saved ✓')
              : safeTranslate(t, 'chat.saveToNotes', 'Save to notes')}
          </button>
        )}
      </div>
    </div>
  );
}

class ChatErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      const { t } = this.props;
      return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 text-center">
            <p className="text-red-600 font-bold mb-2">{safeTranslate(t, 'chat.errorTitle', 'Something went wrong')}</p>
            <p className="text-sm text-gray-600 mb-4">{this.state.error.message}</p>
            <button
              onClick={this.props.onClose}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-bold"
            >
              {safeTranslate(t, 'chat.errorClose', 'Close')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const buildTaskCoachPrompt = (task) => {
  if (!task) {
    return 'You are a helpful task management coach. Help the user plan, break down, and complete their work. Be concise and practical.';
  }
  const steps = Array.isArray(task.steps) ? task.steps : [];
  const done = steps.filter(s => s.status === 'done').length;
  // Computed, not user text — safe to interpolate, but still kept behind
  // delimUserField for the string fields so the shape stays uniform.
  const priority = scoreTask(task);
  // User-controlled fields go through delimUserField so a task name/description
  // cannot break out of the system prompt and inject instructions.
  return `You are a helpful task management coach. The user is working on this task:
- Id: ${delimUserField(task.id, 64)}
- Name: ${delimUserField(task.name || 'Untitled')}
- Status: ${delimUserField(task.status || 'active', 40)}
- Priority: ${delimUserField(task.priority || 'medium', 40)}
- Impact: ${delimUserField(priority.impact, 40)}
- Effort: ${delimUserField(priority.effortTier, 40)}${priority.urgency ? `\n- Urgency: ${delimUserField(priority.urgency, 40)}` : ''}
- Priority score: ${priority.score}/100${priority.isBise ? ' (big impact, small effort — a quick win)' : ''}${task.dueDate ? `\n- Due: ${delimUserField(task.dueDate, 40)}` : ''}${task.description ? `\n- Description: ${delimUserField(task.description, 1000)}` : ''}
- Steps: ${steps.length ? `${done}/${steps.length} done` : 'none yet'}${task.notes ? `\n- Notes: ${delimUserField(task.notes, 1000)}` : ''}
Be concise and practical. Suggest concrete next actions.`;
};

function ChatModalInner({
  task, t, language, onClose, onOpenSettings, onSaveToTask,
  systemPromptOverride,
  simulationTitle,
  autoStart,
  sessionKey = '',
  contextTasks = [],
  onApplyActions,
  conversations,
  initialPrompt = '',
  speakReplies = false,
  onSpeakRepliesChange,
}) {
  // A scripted session always starts over; an open chat picks up where it was left.
  const store = autoStart ? null : conversations;
  const [messages, setMessages] = useState(() => store?.get(sessionKey) ?? []);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modelChange, setModelChange] = useState(null);
  const [failedText, setFailedText] = useState('');
  const [voiceMissing, setVoiceMissing] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const sendingRef = useRef(false);
  const mountedRef = useRef(true);
  const autoStartGen = useRef(0);
  const abortRef = useRef(null);
  const dialogRef = useRef(null);
  useModalA11y(dialogRef, onClose);
  const {
    supported: canDictate, listening, error: dictationError,
    start: startDictation, stop: stopDictation, cancel: cancelDictation,
  } = useSpeechInput({ language, onText: setInput });
  const {
    supported: canSpeak, hasVoice, prime: primeSpeech, speak, stop: stopSpeaking,
  } = useSpeechOutput(language);
  const speakRepliesRef = useRef(speakReplies);
  useEffect(() => { speakRepliesRef.current = speakReplies && canSpeak; }, [speakReplies, canSpeak]);

  const pickerLocale = toPickerLocale(language);
  const [aiReady, setAiReady] = useState(() => loadAIConfigFromStorage());
  const [externalChatFavorite, setExternalChatFavorite] = useState(() => loadExternalChatFavorite());

  const basePrompt = systemPromptOverride || buildTaskCoachPrompt(task);
  const systemPrompt = onApplyActions
    ? [
      basePrompt,
      getTaskContextPrompt(contextTasks),
      ASSISTANT_ACTION_PROTOCOL,
      getReplyLanguagePrompt(language),
    ].join('\n\n')
    : basePrompt;

  const subtitle = simulationTitle
    ? String(simulationTitle)
    : (task?.name ? String(task.name) : safeTranslate(t, 'chat.taskGeneral', 'General coaching'));

  const headerTitle = simulationTitle
    ? safeTranslate(t, 'chat.coachingTitle', 'AI Coaching')
    : safeTranslate(t, 'chat.titleTasks', 'Task Coach');

  const saveHandler = onSaveToTask;
  const saveTarget = task;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (messages.some((message) => message.streaming)) return;
    store?.set(sessionKey, messages);
  }, [messages, store, sessionKey]);

  useEffect(() => {
    setMessages(store?.get(sessionKey) ?? []);
    cancelDictation();
    stopSpeaking();
    setInput('');
    setError('');
    setModelChange(null);
    setLoading(false);
    sendingRef.current = false;
    autoStartGen.current += 1;
    setAiReady(loadAIConfigFromStorage());
  }, [sessionKey, store, cancelDictation, stopSpeaking]);

  useEffect(() => {
    const onConfigUpdated = () => {
      setAiReady(isAIReady());
      setExternalChatFavorite(loadExternalChatFavorite());
    };
    window.addEventListener(AI_CONFIG_UPDATED, onConfigUpdated);
    return () => window.removeEventListener(AI_CONFIG_UPDATED, onConfigUpdated);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!loading) inputRef.current?.focus();
  }, [loading]);

  // Dictated text and a sent message change the box without a keystroke.
  useEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight}px`;
  }, [input]);

  const patchStreamingAssistant = useCallback((content, streaming) => {
    if (!mountedRef.current) return;
    setMessages(prev => {
      if (!prev.length) return prev;
      const updated = [...prev];
      const idx = updated.length - 1;
      if (updated[idx]?.role !== 'assistant') return prev;
      updated[idx] = { role: 'assistant', content: String(content ?? ''), streaming: !!streaming };
      return updated;
    });
  }, []);

  const send = useCallback(async (textOverride) => {
    const explicit = typeof textOverride === 'string' ? textOverride : null;
    const isTrigger = explicit === SIM_TRIGGER;
    const text = isTrigger ? SIM_TRIGGER : (explicit || input).trim();
    if ((!isTrigger && !text) || sendingRef.current) return;
    if (!aiReady) {
      onOpenSettings?.();
      return;
    }

    sendingRef.current = true;
    cancelDictation();
    if (speakRepliesRef.current) primeSpeech();
    const visibleUserMsg = isTrigger ? null : { role: 'user', content: text };
    const historyForApi = visibleUserMsg ? [...messages, visibleUserMsg] : [...messages];
    if (visibleUserMsg) setMessages(historyForApi);
    if (!explicit) setInput('');
    setError('');
    setFailedText('');
    setLoading(true);
    setMessages(prev => [...prev, { role: 'assistant', content: '', streaming: true }]);

    const apiMessages = buildApiMessages(historyForApi, { appendSimBegin: isTrigger });
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const reply = await streamChat(
        apiMessages,
        systemPrompt,
        (partial) => patchStreamingAssistant(partial, true),
        { signal: controller.signal, onModelReplaced: setModelChange },
      );
      if (mountedRef.current) {
        setMessages(prev => {
          const updated = [...prev];
          const idx = updated.length - 1;
          if (idx < 0 || updated[idx]?.role !== 'assistant') return prev;
          updated[idx] = { ...updated[idx], streaming: false };
          return updated;
        });
        if (speakRepliesRef.current) speak(reply);
      }
    } catch (e) {
      if (mountedRef.current && controller.signal.aborted) {
        // Stopped by the user: what already arrived is still worth keeping.
        setMessages(prev => prev
          .filter(m => !m.streaming || m.content)
          .map(m => (m.streaming ? { ...m, streaming: false } : m)));
      } else if (mountedRef.current) {
        setMessages(prev => prev.filter(m => !m.streaming));
        const providerName = PROVIDERS[getCurrentProvider()]?.name || 'AI';
        setError(e?.message || `Request failed (${providerName}). Check your API key and provider in settings.`);
        // isTrigger's SIM_TRIGGER isn't real user text — nothing sensible to
        // hand an external AI in that case.
        setFailedText(isTrigger ? '' : text);
      }
    } finally {
      sendingRef.current = false;
      if (mountedRef.current) setLoading(false);
    }
  }, [aiReady, input, messages, onOpenSettings, patchStreamingAssistant, systemPrompt, cancelDictation, primeSpeech, speak]);

  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    if (!autoStart || !aiReady) return;
    const gen = autoStartGen.current;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled || gen !== autoStartGen.current) return;
      Promise.resolve(sendRef.current(SIM_TRIGGER)).catch(() => {
        if (mountedRef.current) setError('Failed to start session');
      });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [autoStart, aiReady, sessionKey]);

  // "Plan my day" and similar buttons open the chat with the question already asked.
  const initialPromptSentRef = useRef(false);
  useEffect(() => {
    if (!initialPrompt || !aiReady || initialPromptSentRef.current) return undefined;
    // Deferred so Strict Mode's extra unmount cancels it instead of aborting the request.
    const timer = setTimeout(() => {
      initialPromptSentRef.current = true;
      sendRef.current(initialPrompt);
    }, 0);
    return () => clearTimeout(timer);
  }, [initialPrompt, aiReady]);

  const handleApply = (index, actions) => {
    onApplyActions(actions);
    setMessages(prev => prev.map((m, i) => (i === index ? { ...m, applied: true } : m)));
  };

  const handleToggleDictation = () => {
    if (listening) {
      stopDictation();
      return;
    }
    // Otherwise the microphone would write down the reply being read.
    stopSpeaking();
    startDictation(input);
  };

  const handleToggleSpeech = () => {
    if (speakReplies) {
      stopSpeaking();
      setVoiceMissing(false);
      onSpeakRepliesChange(false);
      return;
    }
    if (!hasVoice()) {
      setVoiceMissing(true);
      return;
    }
    onSpeakRepliesChange(true);
    const lastReply = messages.findLast((message) => message.role === 'assistant' && !message.streaming);
    if (lastReply) speak(lastReply.content);
  };

  const handleSave = (content) => {
    if (saveHandler && saveTarget?.id) {
      saveHandler(saveTarget.id, content);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" data-testid="chat-modal">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={headerTitle}
        tabIndex={-1}
        className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col h-[90dvh] sm:h-[min(720px,90dvh)] overflow-hidden outline-none"
      >

        <div className="bg-gradient-to-r from-emerald-600 to-green-600 px-4 py-3 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2 text-white">
            <span className="text-base">{simulationTitle ? '🎭' : <MessageSquare size={16} />}</span>
            <div>
              <p className="font-bold text-sm">{headerTitle}</p>
              {subtitle && <p className="text-white text-xs">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {canSpeak && onSpeakRepliesChange && (
              <button
                type="button"
                onClick={handleToggleSpeech}
                aria-pressed={speakReplies}
                aria-label={safeTranslate(t, 'chat.voice.speakReplies', 'Read replies aloud')}
                title={safeTranslate(t, 'chat.voice.speakReplies', 'Read replies aloud')}
                className="p-2 text-white/80 hover:text-white"
              >
                {speakReplies ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>
            )}
            {!autoStart && messages.length > 0 && !loading && (
              <button
                type="button"
                onClick={() => { stopSpeaking(); setMessages([]); setError(''); }}
                aria-label={safeTranslate(t, 'chat.newChat', 'New chat')}
                title={safeTranslate(t, 'chat.newChat', 'New chat')}
                className="p-2 text-white/80 hover:text-white"
              >
                <SquarePen size={18} />
              </button>
            )}
            <button type="button" onClick={onClose} aria-label={safeTranslate(t, 'chat.close', 'Close')} className="p-2 text-white/80 hover:text-white"><X size={20} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {messages.length === 0 && (
            <div className="mb-3">
              <ConversationIntro locale={pickerLocale} />
            </div>
          )}
          {messages.length === 0 && !loading && (
            <div className="text-center text-gray-400 mt-8">
              {simulationTitle
                ? <p className="text-3xl mb-3">🎭</p>
                : <MessageSquare size={32} className="mx-auto mb-3 opacity-30" />
              }
              <p className="text-sm">
                {simulationTitle
                  ? safeTranslate(t, 'chat.coachingEmpty', 'Starting your coaching session...')
                  : safeTranslate(t, 'chat.empty', 'Start the conversation...')}
              </p>
              {!simulationTitle && saveTarget?.name && (
                <p className="text-xs mt-1 text-gray-500">
                  {safeTranslate(t, 'chat.context', 'Context')}: {saveTarget.name}
                </p>
              )}
              {!simulationTitle && (
                <p className="text-xs text-gray-500 mt-3">
                  {contextTasks.length > 0
                    ? safeTranslate(t, 'chat.seesTasks', 'Your open tasks are shared with the AI provider you chose. You can turn this off under "Make it yours".')
                    : safeTranslate(t, 'chat.seesNothing', 'The assistant only sees what you write here.')}
                </p>
              )}
              {!simulationTitle && aiReady && <QuickPrompts hasTask={Boolean(task)} onPick={send} t={t} />}
            </div>
          )}
          {messages.map((msg, i) => (
            <Message
              key={`${msg.role}-${i}-${msg.streaming ? 's' : 'd'}`}
              msg={msg}
              t={t}
              lang={language}
              tasks={contextTasks}
              onApply={onApplyActions ? (actions) => handleApply(i, actions) : null}
              onSave={saveHandler && saveTarget && !msg.streaming ? handleSave : null}
            />
          ))}
          {modelChange && (
            <p role="status" className="text-center text-xs text-gray-500">
              {safeTranslate(t, 'chat.modelReplaced', 'Your AI model was retired. Now using:')}{' '}
              <bdi>{modelChange.to}</bdi>
            </p>
          )}
          {error && (
            <div className="text-center mt-2 space-y-1">
              <p className="text-red-500 text-xs">{error}</p>
              <button onClick={onOpenSettings} className="text-xs text-purple-600 underline">
                ⚙️ {safeTranslate(t, 'ai.changeSettings', 'Change AI settings')}
              </button>
              <ExternalChatLinks question={failedText} t={t} />
            </div>
          )}
          <div ref={bottomRef} className="h-8" />
        </div>

        <div className="border-t border-gray-100 px-3 py-3 flex-shrink-0">
          {!aiReady ? (
            <NoProviderPrompt
              favorite={externalChatFavorite}
              question={input.trim() || undefined}
              onOpenSettings={onOpenSettings}
              locale={pickerLocale}
            />
          ) : (
            <>
              <VoiceStatus listening={listening} problem={dictationError ?? (voiceMissing ? 'noVoice' : null)} t={t} />
              <div className="flex gap-2 items-end">
                <textarea
                  data-testid="chat-input"
                  ref={inputRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  placeholder={safeTranslate(t, 'chat.placeholder', 'Type a message... (Enter to send)')}
                  rows={1}
                  disabled={loading}
                  className="flex-1 resize-none p-2.5 text-base sm:text-sm bg-white text-gray-800 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-400 outline-none max-h-28 overflow-y-auto disabled:opacity-60"
                />
                {canDictate && (
                  <button
                    type="button"
                    onClick={handleToggleDictation}
                    disabled={loading}
                    aria-pressed={listening}
                    aria-label={safeTranslate(t, 'chat.voice.dictate', 'Speak instead of typing')}
                    title={safeTranslate(t, 'chat.voice.dictate', 'Speak instead of typing')}
                    className={`w-11 h-11 flex items-center justify-center rounded-xl transition-colors flex-shrink-0 disabled:opacity-40 ${
                      listening
                        ? 'bg-red-600 hover:bg-red-700 text-white motion-safe:animate-pulse'
                        : 'border border-gray-200 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    <Mic size={18} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => (loading ? abortRef.current?.abort() : send())}
                  disabled={!loading && !input.trim()}
                  aria-label={loading ? safeTranslate(t, 'chat.stop', 'Stop') : safeTranslate(t, 'chat.send', 'Send')}
                  className="w-11 h-11 flex items-center justify-center rounded-xl transition-colors flex-shrink-0 bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {loading ? <Square size={16} fill="currentColor" /> : <Send size={18} className="rtl:-scale-x-100" />}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ChatModal(props) {
  const sessionKey = props.sessionKey
    || `tasks-${props.simulationTitle || ''}-${props.systemPromptOverride?.length || 0}`;
  return (
    <ChatErrorBoundary onClose={props.onClose} resetKey={sessionKey} t={props.t}>
      <ChatModalInner {...props} sessionKey={sessionKey} />
    </ChatErrorBoundary>
  );
}
