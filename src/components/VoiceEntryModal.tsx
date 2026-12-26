import { queryLedger } from '../voice/queries';
import { speak } from '../voice/speak';
import { creditWarning } from '../utils/collections';
import { formatINR as money } from '../utils/format';
import type { CustomerSummary } from '../types/ledger';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Keyboard,
  Mic,
  MicOff,
  Pencil,
  RefreshCw,
  RotateCcw,
  UserPlus,
  X
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getSpeechLang } from '../i18n';
import type { Customer, TransactionType } from '../types/ledger';
import { formatINR, getTodayDateString } from '../utils/format';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import type { PluginListenerHandle } from '@capacitor/core';
import {
  detectBraveBrowser,
  getSpeechRecognitionCtor,
  isNativeSpeechPlatform,
  isSpeechRecognitionSupported,
  type SpeechRecognitionLike
} from '../utils/speechSupport';
import {
  buildWhisperInitialPrompt,
  parseVoiceTranscript,
  type VoiceMatchCandidate
} from '../utils/voiceParser';

interface VoiceEntryModalProps {
  summaries: CustomerSummary[];
  todayCollections: number;
  speakAnswers: boolean;
  open: boolean;
  customers: Customer[];
  fixedCustomerId?: string | null;
  rushMode?: boolean;
  onCreateCustomer: (name: string) => Promise<Customer>;
  onSaveDraft: (draft: {
    customerId: string | null;
    newCustomerName?: string;
    type: TransactionType;
    amount: number;
    note?: string;
    date: string;
  }) => Promise<string | void>;
  onFallbackManual: (notice?: string) => void;
  onClose: () => void;
}

export function VoiceEntryModal({
  summaries, todayCollections, speakAnswers,
  open,
  customers,
  fixedCustomerId = null,
  rushMode = false,
  onCreateCustomer,
  onSaveDraft,
  onFallbackManual,
  onClose
}: VoiceEntryModalProps) {
  const { t, i18n } = useTranslation();
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const nativeHandlesRef = useRef<PluginListenerHandle[]>([]);
  const nativeLatestTextRef = useRef('');
  const finalizeTimerRef = useRef<number | null>(null);
  const wasOpenRef = useRef(false);

  const [supported] = useState(() => isSpeechRecognitionSupported());
  const [isBrave, setIsBrave] = useState(
    () => typeof navigator !== 'undefined' && 'brave' in navigator
  );
  const [listening, setListening] = useState(false);
  const [answer, setAnswer] = useState('');
  const [transcript, setTranscript] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [canRetry, setCanRetry] = useState(false);

  // Draft fields
  const [hasDraft, setHasDraft] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('__new__');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [closeMatches, setCloseMatches] = useState<VoiceMatchCandidate[]>([]);
  const [hasStrongMatch, setHasStrongMatch] = useState(false);
  const [type, setType] = useState<TransactionType>('gave');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rushEditing, setRushEditing] = useState(false);

  // Ready-to-use initial prompt for an offline Whisper STT adapter
  const whisperInitialPrompt = useMemo(() => buildWhisperInitialPrompt(customers), [customers]);

  const clearFinalizeTimer = () => {
    if (finalizeTimerRef.current !== null) {
      window.clearTimeout(finalizeTimerRef.current);
      finalizeTimerRef.current = null;
    }
  };

  const cleanupNativeListeners = async () => {
    const handles = nativeHandlesRef.current;
    nativeHandlesRef.current = [];
    for (const h of handles) {
      try {
        await h.remove();
      } catch {
        // Ignore
      }
    }
  };

  const stopListening = () => {
    clearFinalizeTimer();
    if (isNativeSpeechPlatform()) {
      void SpeechRecognition.stop().catch(() => {});
      void cleanupNativeListeners();
      setListening(false);
      return;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already stopped
    }
    setListening(false);
  };

  useEffect(() => {
    let active = true;
    detectBraveBrowser().then((brave) => {
      if (active && brave) setIsBrave(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Only reset draft state when modal transitions from closed -> open
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setAnswer('');
      setTranscript('');
      setErrorMsg('');
      setCanRetry(false);
      setHasDraft(false);
      setSelectedCustomerId(
        fixedCustomerId ?? (rushMode ? customers[0]?.id ?? '__new__' : '__new__')
      );
      setNewCustomerName('');
      setCloseMatches([]);
      setHasStrongMatch(false);
      setType('gave');
      setAmount('');
      setNote('');
      setCreatingCustomer(false);
      setSaving(false);
      setRushEditing(false);
      startListening();
    } else if (!open && wasOpenRef.current) {
      stopListening();
    }
    wasOpenRef.current = open;
  }, [open, customers.length, fixedCustomerId, rushMode]);

  const applyTranscriptToDraft = (text: string) => {
    const query = queryLedger(text, summaries, fixedCustomerId);
    if (query) {
      const result = query.kind === 'today' ? t('dashboard.todayCollections') + ' ' + money(todayCollections)
        : query.row ? query.row.customer.name + ' · ' + t('tools.balance') + ' ' + money(query.row.pending)
        : t('tools.unique');
      setHasDraft(false);
      setAnswer(result);
      if (speakAnswers) void speak(result, i18n.language as 'en' | 'gu' | 'hi' | 'mr');
      return;
    }
    setAnswer('');
    const parsed = parseVoiceTranscript(text, customers);
    setType(parsed.type);
    setAmount(parsed.amount);
    setCloseMatches(parsed.matches);
    setHasStrongMatch(parsed.hasStrongMatch);

    if (fixedCustomerId) {
      setSelectedCustomerId(fixedCustomerId);
      setNewCustomerName('');
    } else if (parsed.customerId) {
      setSelectedCustomerId(parsed.customerId);
      setNewCustomerName('');
    } else if (rushMode && parsed.customerName.trim()) {
      setSelectedCustomerId('__new__');
      setNewCustomerName(parsed.customerName);
    } else if (rushMode && customers.some((customer) => customer.id === selectedCustomerId)) {
      setSelectedCustomerId(selectedCustomerId);
      setNewCustomerName('');
    } else {
      setSelectedCustomerId('__new__');
      setNewCustomerName(parsed.customerName);
    }
    setErrorMsg('');
    setHasDraft(true);
    setRushEditing(false);
  };

  const switchToTyping = (notice?: string) => {
    stopListening();
    onClose();
    onFallbackManual(notice);
  };

  const startNativeListening = async () => {
    clearFinalizeTimer();
    setErrorMsg('');
    setCanRetry(false);
    setTranscript('');
    setHasDraft(false);
    nativeLatestTextRef.current = '';

    try {
      const avail = await SpeechRecognition.available();
      if (!avail.available) {
        setErrorMsg(t('voice.unsupported'));
        setCanRetry(false);
        return;
      }

      const perm = await SpeechRecognition.requestPermissions();
      if (perm.speechRecognition !== 'granted') {
        setErrorMsg(t('voice.permissionDenied'));
        setCanRetry(false);
        return;
      }

      await cleanupNativeListeners();

      const partialHandle = await SpeechRecognition.addListener('partialResults', (data) => {
        const text = data.matches?.[0]?.trim() ?? '';
        if (text) {
          nativeLatestTextRef.current = text;
          setTranscript(text);
        }
      });

      const stateHandle = await SpeechRecognition.addListener('listeningState', (data) => {
        if (data.status === 'stopped') {
          setListening(false);
          void cleanupNativeListeners();
          const finalTxt = nativeLatestTextRef.current.trim();
          if (finalTxt) {
            applyTranscriptToDraft(finalTxt);
          } else {
            setErrorMsg(t('voice.noSpeech'));
            setCanRetry(true);
          }
        }
      });

      nativeHandlesRef.current = [partialHandle, stateHandle];
      setListening(true);

      await SpeechRecognition.start({
        language: getSpeechLang(i18n.language),
        maxResults: 1,
        popup: false,
        partialResults: true
      });
    } catch (err) {
      console.error('[VoiceEntry] Native SpeechRecognition error:', err);
      setListening(false);
      void cleanupNativeListeners();
      setErrorMsg(t('voice.networkError'));
      setCanRetry(true);
    }
  };

  const startListening = () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      switchToTyping(t('voice.offlineMessage'));
      return;
    }

    if (isNativeSpeechPlatform()) {
      void startNativeListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    setErrorMsg('');
    setCanRetry(false);
    setTranscript('');
    setHasDraft(false);

    const rec = new Ctor();
    rec.lang = getSpeechLang(i18n.language);
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = rushMode;
    clearFinalizeTimer();

    let latestText = '';
    let hadError = false;

    rec.onresult = (event) => {
      let full = '';
      for (let i = 0; i < event.results.length; i++) {
        full += event.results[i][0].transcript;
      }
      latestText = full.trim();
      setTranscript(latestText);
      if (rushMode) {
        clearFinalizeTimer();
        const lastResult = event.results[event.results.length - 1];
        if (lastResult?.isFinal) {
          finalizeTimerRef.current = window.setTimeout(() => {
            finalizeTimerRef.current = null;
            if (recognitionRef.current === rec) {
              try {
                rec.stop();
              } catch {
                // Recognition may have stopped already.
              }
            }
          }, 1200);
        }
      }
    };

    rec.onerror = (event) => {
      clearFinalizeTimer();
      hadError = true;
      setListening(false);
      console.error('[VoiceEntry] SpeechRecognition error:', event.error);

      if (event.error === 'network') {
        setErrorMsg(t('voice.networkError'));
        setCanRetry(true);
      } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setErrorMsg(t('voice.permissionDenied'));
        setCanRetry(false);
      } else if (event.error === 'audio-capture') {
        setErrorMsg(t('voice.audioCapture'));
        setCanRetry(true);
      } else {
        setErrorMsg(t('voice.noSpeech'));
        setCanRetry(true);
      }
    };

    rec.onend = () => {
      clearFinalizeTimer();
      setListening(false);
      if (latestText) {
        applyTranscriptToDraft(latestText);
      } else if (!hadError) {
        setErrorMsg(t('voice.noSpeech'));
        setCanRetry(true);
      }
    };

    recognitionRef.current = rec;
    try {
      setListening(true);
      rec.start();
    } catch (err) {
      console.error('[VoiceEntry] SpeechRecognition start failed:', err);
      setListening(false);
      setErrorMsg(t('voice.unsupported'));
      setCanRetry(false);
    }
  };

  if (!open) return null;

  const parsedAmountNum = Number(amount);
  const isAmountMissing = !amount.trim() || !Number.isFinite(parsedAmountNum) || parsedAmountNum <= 0;
  const isCustomerUnmatched = !fixedCustomerId && selectedCustomerId === '__new__';
  const selectedCustomerName =
    customers.find((customer) => customer.id === selectedCustomerId)?.name ?? newCustomerName.trim();

  const handleCreateInlineCustomer = async () => {
    const trimmed = newCustomerName.trim();
    if (!trimmed) {
      setErrorMsg(t('customers.nameRequired'));
      return;
    }
    setCreatingCustomer(true);
    setErrorMsg('');
    try {
      const created = await onCreateCustomer(trimmed);
      setSelectedCustomerId(created.id);
      setNewCustomerName('');
      setCloseMatches([{ customerId: created.id, name: created.name, score: 1 }]);
      setHasStrongMatch(true);
    } finally {
      setCreatingCustomer(false);
    }
  };

  const handleConfirmSave = async () => {
    stopListening();
    if (isAmountMissing) {
      setErrorMsg(t('transaction.amountRequired'));
      return;
    }
    if (selectedCustomerId === '__new__' && !newCustomerName.trim()) {
      setErrorMsg(t('customers.nameRequired'));
      return;
    }

    const limit = creditWarning(summaries.find(s => s.customer.id === selectedCustomerId), parsedAmountNum);
    if (type === 'gave' && limit && !window.confirm(t('tools.warn', { limit }))) return;
    setSaving(true);
    try {
      const savedCustomerId = await onSaveDraft({
        customerId: selectedCustomerId === '__new__' ? null : selectedCustomerId,
        newCustomerName: selectedCustomerId === '__new__' ? newCustomerName.trim() : undefined,
        type,
        amount: parsedAmountNum,
        note: note.trim() || undefined,
        date: getTodayDateString()
      });
      if (rushMode) {
        const nextCustomerId =
          savedCustomerId ??
          (selectedCustomerId === '__new__' ? customers[0]?.id ?? '__new__' : selectedCustomerId);
        setSelectedCustomerId(nextCustomerId);
        setNewCustomerName('');
        setCloseMatches([]);
        setHasStrongMatch(false);
        setType('gave');
        setAmount('');
        setNote('');
        setTranscript('');
        setErrorMsg('');
        setCanRetry(false);
        setHasDraft(false);
        setRushEditing(false);
        window.setTimeout(startListening, 0);
      } else {
        onClose();
      }
    } catch (error) {
      console.error('[VoiceEntry] Failed to save voice entry:', error);
      setErrorMsg(t('voice.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-modal-title"
      data-whisper-prompt={whisperInitialPrompt}
    >
      <div
        className="max-h-[95vh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 shadow-2xl sm:rounded-3xl"
        style={{
          backgroundColor: 'var(--bg-card)',
          color: 'var(--text-main)'
        }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="voice-modal-title" className="text-xl font-bold">
            {t(rushMode ? 'voice.rushTitle' : 'voice.title')}
          </h2>
          <button
            type="button"
            onClick={() => {
              stopListening();
              onClose();
            }}
            aria-label={t('actions.close')}
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Immediate Brave warning before user tries */}
        {isBrave && supported && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-2xl p-3 text-xs font-bold leading-relaxed"
            style={{ backgroundColor: 'var(--due-bg)', color: 'var(--due)' }}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('voice.braveWarning')}</span>
          </div>
        )}

        {answer ? (
          <div className="space-y-4 p-4 text-center">
            <p role="status" className="text-xl font-bold">{answer}</p>
            <button className="min-h-12 rounded-xl border px-4" onClick={() => { setAnswer(''); startListening(); }}>
              {t('actions.voiceEntry')}
            </button>
          </div>
        ) : !supported ? (
          <div className="space-y-4 py-4 text-center">
            <div
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--due-bg)', color: 'var(--due)' }}
            >
              <MicOff className="h-8 w-8" />
            </div>
            <p className="text-sm font-semibold leading-relaxed" style={{ color: 'var(--text-main)' }}>
              {t('voice.unsupported')}
            </p>
            <button
              type="button"
              onClick={() => switchToTyping()}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl font-bold"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
            >
              <Keyboard className="h-5 w-5" aria-hidden="true" />
              <span>{t('voice.typeInstead')}</span>
            </button>
          </div>
        ) : !hasDraft ? (
          <div className="flex flex-col items-center space-y-4 py-4 text-center">
            <button
              type="button"
              onClick={listening ? stopListening : startListening}
              aria-label={
                listening
                  ? t(rushMode ? 'voice.stopAndReview' : 'voice.stop')
                  : t('voice.tapToSpeak')
              }
              className={`flex h-24 w-24 items-center justify-center rounded-full shadow-lg transition active:scale-95 ${
                listening ? 'animate-pulse ring-8 ring-amber-400/35' : ''
              }`}
              style={{
                backgroundColor: listening ? 'var(--due)' : '#F59E0B',
                color: listening ? '#FFFFFF' : '#292524'
              }}
            >
              <Mic className="h-11 w-11" />
            </button>

            <div className="space-y-1">
              <p className="text-base font-bold">
                {listening
                  ? t(rushMode ? 'voice.rushListening' : 'voice.listening')
                  : t('voice.tapToSpeak')}
              </p>
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                {t('voice.example')}
              </p>
              <p
                className="inline-block rounded-full px-3 py-1 text-xs font-bold"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--primary)' }}
              >
                {t('voice.digitTip')}
              </p>
            </div>

            {transcript && (
              <div
                className="w-full rounded-2xl p-3 text-left"
                style={{ backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-subtle)' }}
              >
                <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  {t('voice.heard')}
                </p>
                <p className="mt-0.5 text-base font-semibold">{transcript}</p>
              </div>
            )}

            {errorMsg && (
              <div
                className="w-full space-y-3 rounded-2xl p-3.5 text-center"
                style={{ backgroundColor: 'var(--due-bg)', color: 'var(--due)' }}
              >
                <p className="text-sm font-bold leading-relaxed">{errorMsg}</p>
                <div className="flex gap-2.5">
                  {canRetry && (
                    <button
                      type="button"
                      onClick={startListening}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-bold"
                      style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span>{t('voice.retry')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => switchToTyping()}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-bold"
                    style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
                  >
                    <Keyboard className="h-4 w-4" aria-hidden="true" />
                    <span>{t('voice.typeInstead')}</span>
                  </button>
                </div>
              </div>
            )}

            {!errorMsg && (
              <button
                type="button"
                onClick={() => switchToTyping()}
                className="inline-flex min-h-11 items-center gap-1.5 px-3 text-sm font-bold"
                style={{ color: 'var(--primary)' }}
              >
                <Keyboard className="h-4 w-4" aria-hidden="true" />
                <span>{t('voice.typeInstead')}</span>
              </button>
            )}
          </div>
        ) : rushMode && !rushEditing ? (
          <div className="space-y-4">
            <p className="text-sm font-bold" style={{ color: 'var(--primary)' }}>
              {t('voice.draftTitle')}
            </p>
            <div className="space-y-3 rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <div>
                <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  {t('voice.heard')}
                </p>
                <p className="mt-1 text-base font-semibold">{transcript}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                    {t('customers.selectCustomer')}
                  </p>
                  <p className="mt-1 font-bold">
                    {selectedCustomerName || t('voice.missingCustomerHint')}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                    {t('transaction.amount')}
                  </p>
                  <p className="mt-1 font-bold" style={{ color: isAmountMissing ? 'var(--due)' : 'var(--text-main)' }}>
                    {isAmountMissing ? t('voice.missingAmountHint') : formatINR(parsedAmountNum)}
                  </p>
                </div>
              </div>
              <p className="text-sm font-bold">
                {t(type === 'gave' ? 'actions.gave' : 'actions.received')}
              </p>
            </div>

            {errorMsg && (
              <p role="alert" className="text-sm font-bold" style={{ color: 'var(--due)' }}>
                {errorMsg}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setRushEditing(true);
                }}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl font-bold"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                {t('actions.edit')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmSave}
                className="min-h-12 rounded-xl font-bold shadow-sm disabled:opacity-60"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
              >
                {saving ? t('transaction.rushSaving') : t('voice.confirmListenNext')}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Editable Raw Transcript + Re-parse + Speak Again */}
            <div
              className="space-y-2 rounded-2xl p-3"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="voice-raw-transcript" className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  {t('voice.heard')}
                </label>
                <button
                  type="button"
                  onClick={startListening}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-bold"
                  style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('voice.tryAgain')}</span>
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  id="voice-raw-transcript"
                  type="text"
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  className="min-h-11 flex-1 rounded-xl border px-3 text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-main)'
                  }}
                />
                <button
                  type="button"
                  onClick={() => applyTranscriptToDraft(transcript)}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>{t('voice.reparse')}</span>
                </button>
              </div>
            </div>

            <p className="text-sm font-bold" style={{ color: 'var(--primary)' }}>
              {t('voice.draftTitle')}
            </p>

            {/* Gave / Received */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setType('gave')}
                aria-pressed={type === 'gave'}
                className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 font-bold"
                style={{
                  backgroundColor: type === 'gave' ? 'var(--due)' : 'var(--bg-app)',
                  borderColor: type === 'gave' ? 'var(--due)' : 'var(--border-subtle)',
                  color: type === 'gave' ? '#FFFFFF' : 'var(--text-main)'
                }}
              >
                <ArrowUpRight className="h-5 w-5" />
                {t('actions.gave')}
              </button>
              <button
                type="button"
                onClick={() => setType('received')}
                aria-pressed={type === 'received'}
                className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 font-bold"
                style={{
                  backgroundColor: type === 'received' ? 'var(--paid)' : 'var(--bg-app)',
                  borderColor: type === 'received' ? 'var(--paid)' : 'var(--border-subtle)',
                  color: type === 'received' ? '#FFFFFF' : 'var(--text-main)'
                }}
              >
                <ArrowDownLeft className="h-5 w-5" />
                {t('actions.received')}
              </button>
            </div>

            {/* Customer picker + top 3 close-match chips + inline create */}
            <div className="space-y-2">
              <label htmlFor="voice-cust" className="block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                {t('customers.selectCustomer')}
              </label>
              <select
                id="voice-cust"
                value={selectedCustomerId}
                disabled={Boolean(fixedCustomerId)}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="min-h-12 w-full rounded-xl border-2 px-3 text-base font-semibold disabled:opacity-80"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: isCustomerUnmatched ? 'var(--due)' : 'var(--border-subtle)',
                  color: 'var(--text-main)'
                }}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                {!fixedCustomerId && (
                  <option value="__new__">
                    + {newCustomerName ? t('customers.createNewWithName', { name: newCustomerName }) : t('actions.addCustomer')}
                  </option>
                )}
              </select>

              {/* Top 3 close-match chips when multiple are close */}
              {!fixedCustomerId && closeMatches.length > 0 && (!hasStrongMatch || closeMatches.length > 1) && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                    {t('voice.closeMatches')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {closeMatches.map((m) => {
                      const active = selectedCustomerId === m.customerId;
                      return (
                        <button
                          key={m.customerId}
                          type="button"
                          onClick={() => setSelectedCustomerId(m.customerId)}
                          aria-pressed={active}
                          className="min-h-10 rounded-full border px-3.5 text-xs font-bold transition"
                          style={{
                            backgroundColor: active ? 'var(--primary)' : 'var(--bg-app)',
                            borderColor: active ? 'var(--primary)' : 'var(--border-subtle)',
                            color: active ? 'var(--primary-text)' : 'var(--text-main)'
                          }}
                        >
                          {m.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {isCustomerUnmatched && (
                <div className="space-y-2">
                  <p className="text-xs font-bold" style={{ color: 'var(--due)' }}>
                    {t('voice.missingCustomerHint')}
                  </p>
                  <input
                    id="voice-new-name"
                    type="text"
                    value={newCustomerName}
                    onChange={(e) => {
                      setNewCustomerName(e.target.value);
                      setErrorMsg('');
                    }}
                    placeholder={t('customers.namePlaceholder')}
                    aria-label={t('customers.name')}
                    className="min-h-12 w-full rounded-xl border-2 px-3 text-base"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: !newCustomerName.trim() ? 'var(--due)' : 'var(--border-subtle)',
                      color: 'var(--text-main)'
                    }}
                  />
                  {newCustomerName.trim() && (
                    <button
                      type="button"
                      disabled={creatingCustomer}
                      onClick={handleCreateInlineCustomer}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold shadow-xs disabled:opacity-60"
                      style={{ backgroundColor: '#F59E0B', color: '#292524' }}
                    >
                      <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {t('voice.createCustomerButton', { name: newCustomerName.trim() })}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Amount */}
            <div>
              <label htmlFor="voice-amount" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                {t('transaction.amount')}
              </label>
              <input
                id="voice-amount"
                type="number"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="0"
                className="min-h-12 w-full rounded-xl border-2 px-3 text-2xl font-extrabold"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: isAmountMissing ? 'var(--due)' : 'var(--border-subtle)',
                  color: type === 'gave' ? 'var(--due)' : 'var(--paid)'
                }}
              />
              {isAmountMissing && (
                <p className="mt-1 text-xs font-bold" style={{ color: 'var(--due)' }}>
                  {t('voice.missingAmountHint')}
                </p>
              )}
            </div>

            {/* Note */}
            <div>
              <label htmlFor="voice-note" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                {t('transaction.note')}
              </label>
              <input
                id="voice-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('transaction.notePlaceholder')}
                className="min-h-12 w-full rounded-xl border px-3 text-sm"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-main)'
                }}
              />
            </div>

            {errorMsg && (
              <p className="text-sm font-bold" style={{ color: 'var(--due)' }}>
                {errorMsg}
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => switchToTyping()}
                className="min-h-12 flex-1 rounded-xl font-semibold"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                {t('voice.typeInstead')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmSave}
                className="min-h-12 flex-1 rounded-xl font-bold shadow-sm disabled:opacity-60"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
              >
                {t(rushMode ? 'voice.confirmListenNext' : 'actions.save')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
