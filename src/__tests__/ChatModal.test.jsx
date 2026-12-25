import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import userEvent from '@testing-library/user-event';
import ChatModal from '../components/ChatModal';

// vi.hoisted ensures these are available inside the vi.mock factory (which is hoisted to top)
const { mockIsAIReady, mockStreamChat, mockLoadAIConfig } = vi.hoisted(() => ({
  mockIsAIReady: vi.fn(() => true),
  mockLoadAIConfig: vi.fn(() => true),
  mockStreamChat: vi.fn(async (_messages, _system, onChunk) => {
    onChunk('Test response');
    return 'Test response';
  }),
}));

vi.mock('../services/aiAssistant', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isAIReady: mockIsAIReady,
    loadAIConfigFromStorage: mockLoadAIConfig,
    streamChat: mockStreamChat,
  };
});

const t = (key, fallback) => fallback || key;

const defaultProps = {
  task: null,
  t,
  onClose: vi.fn(),
  onOpenSettings: vi.fn(),
  onSaveToTask: vi.fn(),
};

// jsdom does not implement scrollIntoView — stub it out globally
window.HTMLElement.prototype.scrollIntoView = vi.fn();

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  mockIsAIReady.mockReturnValue(true);
  mockLoadAIConfig.mockReturnValue(true);
  mockStreamChat.mockImplementation(async (_messages, _system, onChunk) => {
    onChunk('Test response');
    return 'Test response';
  });
});

describe('ChatModal external AI escape hatch', () => {
  it('offers external AI chat links for the failed message once streamChat rejects', async () => {
    mockStreamChat.mockRejectedValueOnce(new Error('network down'));
    const user = userEvent.setup();
    render(<ChatModal {...defaultProps} />);
    const textarea = screen.getByRole('textbox');
    await user.type(textarea, 'How do I plan a sprint?');
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(screen.getByText('network down')).toBeInTheDocument();
    });
    const claudeLink = screen.getByRole('link', { name: 'Claude' });
    expect(claudeLink).toHaveAttribute('target', '_blank');
    const url = new URL(claudeLink.getAttribute('href'));
    expect(url.hostname).toBe('claude.ai');
    expect(url.searchParams.get('q')).toBe('How do I plan a sprint?');
    expect(screen.getByRole('link', { name: 'ChatGPT' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Gemini (Google AI Mode)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Groq' })).toBeInTheDocument();
  });

  it('does not show external AI chat links when there is no error', async () => {
    const user = userEvent.setup();
    render(<ChatModal {...defaultProps} />);
    const textarea = screen.getByRole('textbox');
    await user.type(textarea, 'Hello');
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    await waitFor(() => {
      expect(screen.getByText('Test response')).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Claude' })).toBeNull();
  });
});

describe('ChatModal — no provider configured', () => {
  beforeEach(() => {
    mockIsAIReady.mockReturnValue(false);
    mockLoadAIConfig.mockReturnValue(false);
  });

  it('shows a conversation intro and a way to open Settings, with no favorite saved', () => {
    render(<ChatModal {...defaultProps} />);
    expect(screen.getByRole('note')).toHaveTextContent(/chatting with AI/i);
    const settingsBtn = screen.getByRole('button', { name: /open ai settings/i });
    fireEvent.click(settingsBtn);
    expect(defaultProps.onOpenSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^ask /i })).toBeNull();
  });

  it('also offers to ask the saved favorite for free, no key required', () => {
    localStorage.setItem('aiExternalChatFavorite', 'claude');
    render(<ChatModal {...defaultProps} />);
    expect(screen.getByRole('button', { name: 'Ask Claude' })).toBeInTheDocument();
  });

  it('renders the picker in Hebrew, dir=rtl, when the app language is he', () => {
    render(<ChatModal {...defaultProps} language="he" />);
    expect(screen.getByRole('note')).toHaveTextContent('אתם משוחחים עם AI');
  });
});

describe('ChatModal reply language', () => {
  it.each([
    ['he', 'ענה בעברית.'],
    ['fr', 'Réponds en français.'],
    ['en', 'Respond in English.'],
  ])('ends the %s prompt with the language instruction, after the English block format', async (language, instruction) => {
    render(<ChatModal {...defaultProps} language={language} onApplyActions={vi.fn()} contextTasks={[]} />);
    await userEvent.type(screen.getByRole('textbox'), 'hi{Enter}');

    await waitFor(() => expect(mockStreamChat).toHaveBeenCalled());
    const systemPrompt = mockStreamChat.mock.calls[0][1];
    expect(systemPrompt.split('\n\n').at(-1)).toContain(instruction);
  });
});

describe('ChatModal voice', () => {
  let recognition;
  let synth;

  beforeEach(() => {
    vi.stubGlobal('SpeechRecognition', class {
      constructor() { recognition = this; }
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
    });
    synth = { getVoices: () => [{ lang: 'en-US' }], speak: vi.fn(), cancel: vi.fn() };
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(text) { this.text = text; } });
  });
  afterEach(() => vi.unstubAllGlobals());

  const spoken = () => synth.speak.mock.calls.map(([{ text }]) => text).filter(Boolean);
  const mic = () => screen.getByRole('button', { name: 'Speak instead of typing' });
  const speaker = () => screen.getByRole('button', { name: 'Read replies aloud' });

  it('puts dictated words in the box without sending, and drops the microphone on send', async () => {
    const user = userEvent.setup();
    render(<ChatModal {...defaultProps} />);

    await user.click(mic());
    act(() => recognition.onresult({ results: [[{ transcript: 'plan my day' }]] }));
    const sentWhileDictating = mockStreamChat.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect([sentWhileDictating, recognition.abort.mock.calls.length]).toEqual([0, 1]);
    expect(mockStreamChat.mock.lastCall[0].at(-1).content).toBe('plan my day');
  });

  it('says why dictation failed', async () => {
    render(<ChatModal {...defaultProps} />);
    await userEvent.setup().click(mic());

    act(() => { recognition.onerror({ error: 'not-allowed' }); recognition.onend(); });

    expect(screen.getByText(/The microphone is blocked/)).toBeInTheDocument();
  });

  it.each([[true, ['Test response']], [false, []]])('with reading aloud %s, speaks %j', async (speakReplies, expected) => {
    const user = userEvent.setup();
    render(<ChatModal {...defaultProps} speakReplies={speakReplies} onSpeakRepliesChange={vi.fn()} />);

    await user.type(screen.getByRole('textbox'), 'hi{Enter}');
    await screen.findByText('Test response');

    await waitFor(() => expect(spoken()).toEqual(expected));
  });

  it.each([
    ['turns on when the device has a voice', 'en-US', false, [[true]]],
    ['turns off', 'en-US', true, [[false]]],
    ['stays off when no voice speaks the language', 'fr-FR', false, []],
  ])('%s', async (_case, lang, speakReplies, expected) => {
    synth.getVoices = () => [{ lang }];
    const onSpeakRepliesChange = vi.fn();
    render(<ChatModal {...defaultProps} speakReplies={speakReplies} onSpeakRepliesChange={onSpeakRepliesChange} />);

    await userEvent.setup().click(speaker());

    expect(onSpeakRepliesChange.mock.calls).toEqual(expected);
    expect(Boolean(screen.queryByText(/no voice for this language/))).toBe(expected.length === 0);
  });
});
